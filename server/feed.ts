// The Needs-you list as a JSON feed file, for dashboards that read files instead of calling Paseo.
// Format version 1, described in README "Needs-you feed".
import { mkdir, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { NEEDS_YOU, type Report, type Session, type Triage } from "../shared/rpc.ts";

export const FEED_SOURCE = "session-watch";

export interface FeedItem {
  key: string;
  kind: "agent";
  title: string;
  needsMe: true;
  reason: string;
  status: Triage;
  priority: number;
  cwd?: string;
  updatedAt?: string;
  payload: {
    agentId: string;
    shortId: string;
    workspaceId: string | null;
    provider: string;
    project: string;
    lastText: string | null;
  };
}

export interface Feed {
  version: 1;
  source: typeof FEED_SOURCE;
  generatedAt: string;
  items: FeedItem[];
}

const REASONS: Partial<Record<Triage, string>> = {
  permission: "Waiting for permission",
  error: "Stopped with an error",
  question: "Asked a question",
  unread: "Finished, unread",
};

/** 0 urgent … 3 info. A blocked agent outranks one that simply finished. */
const PRIORITY: Partial<Record<Triage, number>> = { permission: 1, error: 1, question: 1, unread: 2 };

const REASON_MAX = 200;

function reason(s: Session): string {
  const label = REASONS[s.triage] ?? s.triage;
  if (!s.lastText) return label;
  const text = `${label}: ${s.lastText}`;
  return text.length <= REASON_MAX ? text : `${text.slice(0, REASON_MAX - 1)}…`;
}

/** ISO time with offset, or undefined when Paseo gave something else. */
function isoTime(value: string | null): string | undefined {
  if (!value || Number.isNaN(Date.parse(value))) return undefined;
  return new Date(value).toISOString();
}

/** Sessions on the Needs-you list, one item each. Seen sessions are already left out by triage. */
export function buildFeed(report: Pick<Report, "generatedAt" | "sessions">): Feed {
  return {
    version: 1,
    source: FEED_SOURCE,
    generatedAt: new Date(report.generatedAt).toISOString(),
    items: report.sessions
      .filter((s) => NEEDS_YOU.includes(s.triage))
      .map((s) => ({
        key: `agent:${s.id}`,
        kind: "agent",
        title: s.title,
        needsMe: true,
        reason: reason(s),
        status: s.triage,
        priority: PRIORITY[s.triage] ?? 2,
        ...(s.cwd.startsWith("/") ? { cwd: s.cwd } : {}),
        ...(isoTime(s.attentionAt) ? { updatedAt: isoTime(s.attentionAt) } : {}),
        payload: {
          agentId: s.id,
          shortId: s.shortId,
          workspaceId: s.workspaceId,
          provider: s.provider,
          project: s.project,
          lastText: s.lastText,
        },
      })),
  };
}

/** `~/x` → home-relative; anything else must already be absolute. null when the setting is off (empty). */
export function resolveFeedPath(setting: string, home = homedir()): string | null {
  const value = setting.trim();
  if (!value) return null;
  const path = value === "~" ? home : value.startsWith("~/") ? join(home, value.slice(2)) : value;
  if (!isAbsolute(path)) throw new Error(`feed path must be absolute or start with ~/: ${value}`);
  return path;
}

/** Write atomically: a reader sees the old file or the new one, never half of one. */
export async function writeFeed(path: string, feed: Feed): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const tmp = `${path}.tmp`;
  await writeFile(tmp, `${JSON.stringify(feed, null, 2)}\n`, { mode: 0o600 });
  await rename(tmp, path);
}
