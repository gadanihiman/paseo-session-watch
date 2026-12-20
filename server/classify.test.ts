import assert from "node:assert/strict";
import { test } from "node:test";
import type { Session } from "../shared/rpc.ts";
import { classify, descendants, summary } from "./classify.ts";
import { digestDue, localDay } from "./schedule.ts";
import { contextTokens } from "./transcript.ts";

const RULES = { compactTokens: 150_000, freshTokens: 300_000, archiveIdleHours: 72, archiveHeavyIdleHours: 24 };

function s(id: string, size: number | null = 100_000, idle = 1, extra: Partial<Session> = {}): Session {
  return {
    id, shortId: id, workspaceId: null, title: "x", folder: "f", cwd: "/f", provider: "claude", status: "idle",
    busy: false, idleHours: idle, size, prWatches: 0, parentId: null,
    project: "p", triage: "quiet", lastText: null, attentionAt: null, ...extra,
  };
}
const ids = (sessions: Session[], canArchive = true) =>
  Object.values(classify(sessions, RULES, canArchive)).map((g) => g.map((x) => x.id));

test("size bands", () => {
  assert.deepEqual(ids([s("a", 300_000), s("b", 150_000), s("c", 149_999)]), [["a"], ["b"], []]);
});

test("archive after idle; heavy sessions sooner", () => {
  assert.deepEqual(ids([s("a", 400_000, 24), s("b", 1, 71), s("c", null, 72)]), [[], [], ["a", "c"]]);
});

test("busy and PR-watched sessions are never archived", () => {
  assert.deepEqual(ids([s("a", 400_000, 99, { busy: true }), s("b", 400_000, 99, { prWatches: 1 })])[2], []);
});

test("an active descendant protects every ancestor", () => {
  assert.deepEqual(ids([s("p", 1, 99), s("c", 1, 99, { parentId: "p" }), s("g", 1, 1, { parentId: "c" })])[2], []);
  assert.deepEqual(ids([s("p", 1, 99), s("c", 1, 99, { parentId: "p" })])[2], ["p", "c"]);
});

test("unreadable PR watches withhold all archive suggestions", () => {
  assert.deepEqual(ids([s("a", 400_000, 99)], false), [["a"], [], []]);
});

test("descendants", () => {
  const all = [s("p"), s("c", 1, 1, { parentId: "p" }), s("g", 1, 1, { parentId: "c" }), s("x")];
  assert.deepEqual(descendants(all, "p").map((x) => x.id), ["c", "g"]);
});

test("summary", () => {
  assert.equal(summary({ fresh: [], compact: [], archive: [] }), null);
  const text = summary(classify([s("a", 593_000, 1, { title: "big one" }), s("b", 1, 99)], RULES));
  assert.equal(text, "🔴 1 too big · 🗄️ 1 to archive\nBiggest: 593k big one");
});

const call = (n: number, extra: object = {}) =>
  JSON.stringify({ type: "assistant", message: { model: "m", usage: { input_tokens: n } }, ...extra });

test("context tokens from a transcript", () => {
  const boundary = JSON.stringify({ type: "system", subtype: "compact_boundary", compactMetadata: { postTokens: 7 } });
  assert.equal(contextTokens([call(5), call(9), call(99, { isSidechain: true }), "{bad usage"]), 9);
  assert.equal(contextTokens([call(900), boundary]), 7);
  assert.equal(contextTokens([boundary, call(12)]), 12);
  assert.equal(contextTokens([]), null);
});

test("digest schedule in local time", () => {
  const at = (iso: string) => Date.parse(iso);
  assert.deepEqual(localDay(at("2026-12-12T17:30:00Z"), 7), { day: "2026-12-13", hour: 0 });
  assert.equal(digestDue(at("2026-12-13T00:59:00Z"), 8, 7, "2026-12-12"), false); // 07:59 at UTC+7
  assert.equal(digestDue(at("2026-12-13T01:00:00Z"), 8, 7, "2026-12-12"), true); // 08:00 at UTC+7
  assert.equal(digestDue(at("2026-12-13T05:00:00Z"), 8, 7, "2026-12-13"), false); // already sent
});
