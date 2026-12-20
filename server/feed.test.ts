import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Session } from "../shared/rpc.ts";
import { watchSettings } from "../shared/settings.ts";
import { buildFeed, resolveFeedPath, writeFeed } from "./feed.ts";

const session = (id: string, extra: Partial<Session> = {}): Session => ({
  id,
  shortId: id.slice(0, 7),
  workspaceId: "ws-1",
  title: `Session ${id}`,
  folder: "bundle-backend",
  cwd: "/home/me/projects/web-app",
  provider: "claude",
  status: "idle",
  busy: false,
  idleHours: 1,
  size: 1000,
  prWatches: 0,
  parentId: null,
  project: "bundle-backend",
  triage: "quiet",
  lastText: null,
  attentionAt: null,
  ...extra,
});

const NOW = Date.parse("2026-12-20T06:00:00Z");

test("the feed setting is off by default and accepts only absolute or ~/ paths", () => {
  assert.equal(watchSettings.schema.parse({}).needsYouFeedPath, "");
  assert.ok(watchSettings.schema.safeParse({ needsYouFeedPath: "~/feeds/session-watch.json" }).success);
  assert.ok(watchSettings.schema.safeParse({ needsYouFeedPath: "/tmp/f.json" }).success);
  assert.ok(!watchSettings.schema.safeParse({ needsYouFeedPath: "feeds/f.json" }).success);
});

test("only sessions that need you are exported, with reason, cwd and agent id", () => {
  const feed = buildFeed({
    generatedAt: NOW,
    sessions: [
      session("perm-0001", { triage: "permission", attentionAt: "2026-12-20T12:50:00+07:00" }),
      session("ques-0002", { triage: "question", lastText: "Shall I deploy it now?" }),
      session("unrd-0003", { triage: "unread" }),
      session("errr-0004", { triage: "error" }),
      session("work-0005", { triage: "working" }),
      session("prpr-0006", { triage: "pr" }),
      session("quie-0007", { triage: "quiet" }),
    ],
  });
  assert.equal(feed.version, 1);
  assert.equal(feed.source, "session-watch");
  assert.equal(feed.generatedAt, "2026-12-20T06:00:00.000Z");
  assert.deepEqual(
    feed.items.map((i) => [i.key, i.status, i.priority, i.reason]),
    [
      ["agent:perm-0001", "permission", 1, "Waiting for permission"],
      ["agent:ques-0002", "question", 1, "Asked a question: Shall I deploy it now?"],
      ["agent:unrd-0003", "unread", 2, "Finished, unread"],
      ["agent:errr-0004", "error", 1, "Stopped with an error"],
    ],
  );
  const [first] = feed.items;
  assert.equal(first?.kind, "agent");
  assert.equal(first?.needsMe, true);
  assert.equal(first?.title, "Session perm-0001");
  assert.equal(first?.cwd, "/home/me/projects/web-app");
  assert.equal(first?.updatedAt, "2026-12-20T05:50:00.000Z");
  assert.equal(first?.payload.agentId, "perm-0001");
});

test("missing cwd and attention time are left out; long reasons are capped", () => {
  const [item] = buildFeed({
    generatedAt: NOW,
    sessions: [session("x", { triage: "unread", cwd: "", attentionAt: "not a time", lastText: "a".repeat(500) })],
  }).items;
  assert.ok(item);
  assert.equal("cwd" in item, false);
  assert.equal("updatedAt" in item, false);
  assert.equal(item.reason.length, 200);
  assert.ok(item.reason.endsWith("…"));
});

test("an empty list is still a feed, so a reader can tell 'nothing' from 'not running'", () => {
  assert.deepEqual(buildFeed({ generatedAt: NOW, sessions: [session("q")] }).items, []);
});

test("resolveFeedPath: empty is off, ~/ is expanded, relative is refused", () => {
  assert.equal(resolveFeedPath("  "), null);
  assert.equal(resolveFeedPath("~/a/b.json", "/home/me"), "/home/me/a/b.json");
  assert.equal(resolveFeedPath("/x/y.json", "/home/me"), "/x/y.json");
  assert.throws(() => resolveFeedPath("a/b.json", "/home/me"), /absolute/);
});

test("writeFeed creates the folder and replaces the file without leaving a temp file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "session-watch-feed-"));
  try {
    const path = join(dir, "nested", "session-watch.json");
    await writeFeed(path, buildFeed({ generatedAt: NOW, sessions: [session("a", { triage: "unread" })] }));
    await writeFeed(path, buildFeed({ generatedAt: NOW + 60_000, sessions: [] }));
    const written = JSON.parse(await readFile(path, "utf8"));
    assert.equal(written.generatedAt, "2026-12-20T06:01:00.000Z");
    assert.deepEqual(written.items, []);
    assert.deepEqual(await readdir(join(dir, "nested")), ["session-watch.json"]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
