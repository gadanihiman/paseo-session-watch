// Reads every open Paseo session into the plain shape the rules use.
import type { PluginHookContext } from "@getpaseo/plugin/server";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import type { Session } from "../shared/rpc.ts";
import { triage } from "./triage.ts";

export type Paseo = PluginHookContext["paseo"];
const PARENT = "paseo.parent-agent-id";

export function paseoHome(): string {
  return process.env.PASEO_HOME ?? join(homedir(), ".paseo");
}

/**
 * Agents watching a PR, counted per agent. Paseo has no API for this, so it reads the daemon's
 * own file. null means the file exists but cannot be read, so archive suggestions are withheld.
 */
export async function prWatches(home = paseoHome()): Promise<Map<string, number> | null> {
  let text: string;
  try {
    text = await readFile(join(home, "change-request-watches.json"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return new Map();
    return null;
  }
  try {
    const counts = new Map<string, number>();
    for (const watch of JSON.parse(text) as Array<{ watchers?: Array<{ agentId?: unknown }> }>) {
      for (const w of watch.watchers ?? []) {
        if (typeof w.agentId === "string") counts.set(w.agentId, (counts.get(w.agentId) ?? 0) + 1);
      }
    }
    return counts;
  } catch {
    return null;
  }
}

type Entry = Awaited<ReturnType<Paseo["agents"]["list"]>>["entries"][number];

export async function listAgents(paseo: Paseo): Promise<Entry[]> {
  const agents: Entry[] = [];
  let cursor: string | undefined;
  do {
    const page = await paseo.agents.list({ page: { limit: 200, ...(cursor ? { cursor } : {}) } });
    agents.push(...page.entries);
    cursor = page.pageInfo.hasMore ? (page.pageInfo.nextCursor ?? undefined) : undefined;
  } while (cursor);
  return agents.filter((entry) => !entry.agent.archivedAt);
}

export interface Readers {
  tokensFor(sessionId: string): Promise<number | null>;
  lastTextFor(sessionId: string): Promise<string | null>;
  /** The attention time the user marked as seen, per agent. */
  seen: Record<string, string>;
}

export async function collect(
  paseo: Paseo,
  now: number,
  readers: Readers,
): Promise<{ sessions: Session[]; watchesReadable: boolean }> {
  const [entries, watches] = await Promise.all([listAgents(paseo), prWatches()]);
  const home = homedir();
  const sessions = await Promise.all(
    entries.map(async ({ agent, project }): Promise<Session> => {
      let size = agent.lastUsage?.contextWindowUsedTokens ?? null;
      const persistence = agent.persistence as { nativeHandle?: string; sessionId?: string } | null | undefined;
      const sessionId = persistence?.nativeHandle ?? persistence?.sessionId;
      if (size === null && sessionId) size = await readers.tokensFor(sessionId).catch(() => null);
      const lastText = sessionId ? await readers.lastTextFor(sessionId).catch(() => null) : null;
      const busy =
        !["idle", "closed", "error"].includes(agent.status) ||
        Boolean(agent.backgroundWork?.count) ||
        agent.pendingPermissions.length > 0 ||
        agent.attentionReason === "permission";
      const cwd = agent.cwd ?? "";
      const parentId = agent.labels?.[PARENT] ?? null;
      const watching = watches?.get(agent.id) ?? 0;
      const attentionAt = agent.attentionTimestamp ?? null;
      return {
        id: agent.id,
        shortId: agent.id.slice(0, 7),
        workspaceId: agent.workspaceId ?? null,
        title: agent.title?.trim() || "(untitled)",
        folder: cwd === home ? "home" : basename(cwd.replace(/\/+$/, "")) || "/",
        cwd,
        provider: agent.provider,
        status: agent.status,
        busy,
        idleHours: Math.max(0, (now - Date.parse(agent.updatedAt)) / 3_600_000),
        size,
        prWatches: watching,
        parentId,
        project: project?.projectName ?? (basename(cwd) || "other"),
        lastText: lastText ? oneLine(lastText) : null,
        attentionAt,
        triage: triage(
          {
            status: agent.status,
            busy,
            pendingPermissions: agent.pendingPermissions.length,
            requiresAttention: Boolean(agent.requiresAttention),
            attentionReason: agent.attentionReason ?? null,
            attentionAt,
            prWatches: watching,
            lastText,
            isChild: parentId !== null,
          },
          readers.seen[agent.id] ?? null,
        ),
      };
    }),
  );
  return { sessions, watchesReadable: watches !== null };
}

/** The last paragraph of a reply, flattened to one line and capped. */
function oneLine(text: string, max = 220): string {
  const paragraphs = text.trim().split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  const last = paragraphs.at(-1) ?? "";
  return last.length <= max ? last : "…" + last.slice(last.length - max + 1);
}
