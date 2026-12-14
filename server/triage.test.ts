import assert from "node:assert/strict";
import { test } from "node:test";
import { workspaceTriage } from "../shared/format.ts";
import type { Session } from "../shared/rpc.ts";
import { lastAssistantText } from "./transcript.ts";
import { asksQuestion, type Signals, triage } from "./triage.ts";

const base: Signals = {
  status: "idle", busy: false, pendingPermissions: 0, requiresAttention: false, attentionReason: null,
  attentionAt: null, prWatches: 0, lastText: null, isChild: false,
};
const t = (extra: Partial<Signals>, seen: string | null = null) => triage({ ...base, ...extra }, seen);
const finished = { requiresAttention: true, attentionReason: "finished", attentionAt: "2026-12-13T01:00:00Z" };

test("blocked states come first, even while running", () => {
  assert.equal(t({ busy: true, status: "running", pendingPermissions: 1 }), "permission");
  assert.equal(t({ status: "error" }), "error");
  assert.equal(t({ busy: true, status: "running" }), "working");
});

test("an unread finished turn needs you; a question is called out", () => {
  assert.equal(t(finished), "unread");
  assert.equal(t({ ...finished, lastText: "Done.\n\nShall I deploy it now?" }), "question");
});

test("seen hides it until Paseo raises attention again", () => {
  assert.equal(t(finished, "2026-12-13T01:00:00Z"), "quiet");
  assert.equal(t(finished, "2026-12-12T01:00:00Z"), "unread");
});

test("a finished subagent reports to its parent, not to you", () => {
  assert.equal(t({ ...finished, isChild: true }), "quiet");
  assert.equal(t({ isChild: true, pendingPermissions: 1 }), "permission");
});

test("PR watches and quiet", () => {
  assert.equal(t({ prWatches: 2 }), "pr");
  assert.equal(t({}), "quiet");
});

test("question detection", () => {
  assert.equal(asksQuestion("Shall I continue?**"), true);
  assert.equal(asksQuestion("Done.\n\nStart with step 1? I will stop there."), true);
  assert.equal(asksQuestion("Ok?\n\nDone, see https://x.dev/a?b=1 and `a?b`."), false);
  assert.equal(asksQuestion(null), false);
});

test("last assistant text skips subagents, synthetic and cut lines", () => {
  const a = (text: string, extra: object = {}) =>
    JSON.stringify({ type: "assistant", message: { model: "m", content: [{ type: "text", text }] }, ...extra });
  const lines = ['ant","message":{"content"', a("first"), a("second"), a("sub", { isSidechain: true }),
    JSON.stringify({ type: "assistant", message: { model: "m", content: [{ type: "tool_use" }] } })];
  assert.equal(lastAssistantText(lines), "second");
  assert.equal(lastAssistantText([]), null);
});

test("workspace shows its most urgent session", () => {
  const s = (triage: Session["triage"]) => ({ triage }) as Session;
  assert.equal(workspaceTriage([s("pr"), s("unread"), s("working")]), "unread");
  assert.equal(workspaceTriage([]), "quiet");
});

test("sample sessions cover every state", async () => {
  const { sampleSessions } = await import("./sample.ts");
  const states = new Set(sampleSessions(Date.parse("2026-12-14T00:00:00Z"), {}).map((s) => s.triage));
  assert.deepEqual([...states].sort(), ["error", "permission", "pr", "question", "quiet", "unread", "working"]);
});
