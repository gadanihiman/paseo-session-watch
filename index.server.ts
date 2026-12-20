import type { PluginServerContext } from "@getpaseo/plugin/server";
import { classify, summary } from "./server/classify.ts";
import { collect, type Paseo } from "./server/collect.ts";
import { buildFeed, resolveFeedPath, writeFeed } from "./server/feed.ts";
import { digestDue, localDay } from "./server/schedule.ts";
import { access } from "node:fs/promises";
import { join } from "node:path";
import { sampleSessions } from "./server/sample.ts";
import { dataDir, loadState, saveState, type State } from "./server/store.ts";
import { createLastTextReader, createTranscriptReader } from "./server/transcript.ts";
import { archiveRpc, digestRpc, NEEDS_YOU, type Report, reportRpc, seenRpc } from "./shared/rpc.ts";
import { watchSettings, type WatchSettings } from "./shared/settings.ts";

const TICK_MS = 5 * 60_000;
const REPORT_MAX_AGE_MS = 60_000;
/** How often the Needs-you feed is rewritten while its path is set. */
const FEED_MS = 60_000;

export default function contribute(server: PluginServerContext) {
  const settings = server.registerSettings(watchSettings);
  const tokensFor = createTranscriptReader();
  const lastTextFor = createLastTextReader();
  const log = (what: string, error: unknown) => console.error(`session-watch: ${what} failed`, String(error));

  // Paseo hands out its API only inside hooks and RPC calls, so the timer uses the latest one.
  let paseo: Paseo | null = null;
  let cached: Report | null = null;
  let building: Promise<Report> | null = null;
  let state: State | null = null;
  /** Last feed export error, so a broken path is logged once rather than every minute. */
  let feedError: string | null = null;
  /** Exports run one after another, so an older list never lands after a newer one. */
  let exporting: Promise<void> = Promise.resolve();

  /** The setting, else the app's time zone, else the daemon's. */
  function offsetHours(values: WatchSettings): number {
    return values.utcOffsetHours ?? state?.appUtcOffsetHours ?? -new Date().getTimezoneOffset() / 60;
  }

  /** Loads the saved state once; a first run starts with today's digest counted as sent. */
  async function current(values: WatchSettings): Promise<State> {
    if (state) return state;
    const saved = await loadState();
    state = saved ?? { lastDigestDay: null };
    const today = localDay(Date.now(), offsetHours(values));
    if (!saved) state.lastDigestDay = today.hour >= values.digestHour ? today.day : null;
    state.seen ??= {};
    if (!saved) await saveState(state);
    return state;
  }

  async function rules(): Promise<WatchSettings> {
    const read = await settings.read();
    if (read.status !== "ready") throw new Error(`settings unreadable (${read.status})`);
    return read.values;
  }

  async function build(api: Paseo): Promise<Report> {
    const now = Date.now();
    const values = await rules();
    const saved = await current(values);
    // A file named sample-mode in the plugin's data folder swaps in sample sessions, for screenshots.
    const sample = await access(join(dataDir(), "sample-mode")).then(() => true, () => false);
    const { sessions, watchesReadable } = sample
      ? { sessions: sampleSessions(now, saved.seen ?? {}), watchesReadable: true }
      : await collect(api, now, { tokensFor, lastTextFor, seen: saved.seen ?? {} });
    const groups = classify(sessions, values, watchesReadable);
    cached = {
      generatedAt: now,
      open: sessions.length,
      sessions,
      ...groups,
      warning: watchesReadable ? null : "PR watches could not be read, so nothing is suggested for archiving.",
      compactTokens: values.compactTokens,
      freshTokens: values.freshTokens,
      composerWarnings: values.composerWarnings && !sample,
      handoffCommand: values.handoffCommand.trim(),
      sample,
    };
    if (!sample) {
      const latest = cached;
      exporting = exporting.then(() => exportFeed(values.needsYouFeedPath, latest));
    }
    return cached;
  }

  /** Writes the Needs-you list to the feed path, when one is set. Never throws. */
  async function exportFeed(setting: string, latest: Report): Promise<void> {
    try {
      const path = resolveFeedPath(setting);
      if (!path) return;
      await writeFeed(path, buildFeed(latest));
      if (feedError) console.log("session-watch: feed export works again");
      feedError = null;
    } catch (error) {
      if (String(error) !== feedError) log("feed export", error);
      feedError = String(error);
    }
  }

  /** Rebuilds the report every FEED_MS while the feed is on, so the file stays fresh with no screen open. */
  async function feedTick() {
    if (!paseo) return;
    try {
      if (resolveFeedPath((await rules()).needsYouFeedPath)) await report(paseo, true);
    } catch (error) {
      log("feed refresh", error);
    }
  }

  function report(api: Paseo, refresh = false): Promise<Report> {
    if (!refresh && cached && Date.now() - cached.generatedAt < REPORT_MAX_AGE_MS) return Promise.resolve(cached);
    building ??= build(api).finally(() => (building = null));
    return building;
  }

  async function sendDigest(api: Paseo, day: string): Promise<string> {
    const fresh = await report(api, true);
    const text = summary(fresh, fresh.sessions.filter((s) => NEEDS_YOU.includes(s.triage)).length);
    if (!text) return "Nothing to report.";
    const result = await server.notifications.send({
      title: "🧹 Paseo sessions",
      body: text,
      key: `digest:${day}`,
      open: { type: "screen", screenId: "main" },
    });
    return result.status === "sent" ? "Summary sent." : `Summary not sent (${result.status}).`;
  }

  let ticking = false;
  async function tick() {
    if (!paseo || ticking) return;
    ticking = true;
    try {
      const values = await rules();
      const now = Date.now();
      state = await current(values);
      const offset = offsetHours(values);
      const today = localDay(now, offset);
      if (!values.digestEnabled || !digestDue(now, values.digestHour, offset, state.lastDigestDay)) return;
      state = { ...state, lastDigestDay: today.day };
      await saveState(state);
      console.log(`session-watch: digest ${today.day}: ${await sendDigest(paseo, today.day)}`);
    } catch (error) {
      log("daily summary", error);
    } finally {
      ticking = false;
    }
  }

  const take = (api: Paseo) => {
    const first = paseo === null;
    paseo = api;
    if (!first) return;
    void report(api, true)
      .then((r) => {
        const count = (t: string) => r.sessions.filter((s) => s.triage === t).length;
        console.log(
          `session-watch: ready, ${r.open} open; triage: permission ${count("permission")}, error ${count("error")}, ` +
            `question ${count("question")}, unread ${count("unread")}, working ${count("working")}, pr ${count("pr")}, ` +
            `quiet ${count("quiet")}; cost: ${r.fresh.length} too big, ${r.archive.length} to archive, ${r.compact.length} to compact`,
        );
      })
      .catch((error) => log("first report", error))
      .then(() => tick());
  };
  const timer = setInterval(() => void tick(), TICK_MS);
  const feedTimer = setInterval(() => void feedTick(), FEED_MS);

  const unhook = [
    server.addHook("agent.turn.before", async (_event, context) => take(context.paseo)),
    server.addHook("agent.turn.after", async (_event, context) => take(context.paseo)),
    server.addHook("agent.archive.after", async (_event, context) => {
      take(context.paseo);
      cached = null;
    }),
    server.addHook("terminal.create.before", async (_event, context) => take(context.paseo)),
  ];

  server.handle(reportRpc, async ({ refresh, utcOffsetMinutes }, context) => {
    take(context.paseo);
    if (utcOffsetMinutes !== undefined) {
      const hours = utcOffsetMinutes / 60;
      const saved = await current(await rules());
      if (saved.appUtcOffsetHours !== hours) {
        state = { ...saved, appUtcOffsetHours: hours };
        await saveState(state);
      }
    }
    return report(context.paseo, refresh);
  });

  server.handle(digestRpc, async (_input, context) => {
    take(context.paseo);
    const values = await rules();
    return { message: await sendDigest(context.paseo, `manual:${Date.now()}`) + (values.digestEnabled ? "" : " (daily summary is off)") };
  });

  server.handle(seenRpc, async ({ agentIds }, context) => {
    take(context.paseo);
    const latest = await report(context.paseo);
    const saved = await current(await rules());
    const open = new Map(latest.sessions.map((s) => [s.id, s]));
    const seen: Record<string, string> = {};
    // Keep only open sessions, so the file never grows without bound.
    for (const [id, at] of Object.entries(saved.seen ?? {})) if (open.has(id)) seen[id] = at;
    let marked = 0;
    for (const id of agentIds) {
      const at = open.get(id)?.attentionAt;
      if (at) {
        seen[id] = at;
        marked++;
      }
    }
    state = { ...saved, seen };
    await saveState(state);
    cached = null;
    return { message: marked ? null : "Nothing to mark: Paseo has no attention time for it." };
  });

  server.handle(archiveRpc, async ({ agentIds }, context) => {
    take(context.paseo);
    // Check again right before archiving: the screen may be minutes old.
    const fresh = await report(context.paseo, true);
    const allowed = new Map(fresh.archive.map((s) => [s.id, s]));
    const archived: string[] = [];
    const skipped: Array<{ agentId: string; reason: string }> = [];
    const depth = (id: string): number => {
      let d = 0;
      for (let s = allowed.get(id); s?.parentId && allowed.has(s.parentId) && d < 50; s = allowed.get(s.parentId)) d++;
      return d;
    };
    // Children first, so a parent's cascade never races a child we archive ourselves.
    const order = [...new Set(agentIds)].sort((a, b) => depth(b) - depth(a));
    for (const agentId of order) {
      if (!allowed.has(agentId)) {
        skipped.push({ agentId, reason: "no longer safe to archive" });
        continue;
      }
      try {
        const handle = context.paseo.agents.ref(agentId);
        await handle.refresh();
        if (!handle.archivedAt) await handle.archive();
        archived.push(agentId);
      } catch (error) {
        skipped.push({ agentId, reason: String(error).slice(0, 200) });
      }
    }
    cached = null;
    console.log(`session-watch: archived ${archived.length}, skipped ${skipped.length}`);
    return { archived, skipped };
  });

  return () => {
    clearInterval(timer);
    clearInterval(feedTimer);
    for (const stop of unhook) stop();
  };
}
