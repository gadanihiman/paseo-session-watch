// Context size of a Claude session from its transcript, for sessions Paseo has not loaded
// since it started (Paseo only reports usage for loaded sessions).
import { createReadStream } from "node:fs";
import { open, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

type Usage = Record<string, number | null | undefined>;

/** Prompt tokens of the last main-thread API call, i.e. what the next message re-sends. */
export function contextTokens(lines: Iterable<string>): number | null {
  let size: number | null = null;
  for (const line of lines) size = step(size, line);
  return size;
}

function step(size: number | null, line: string): number | null {
  if (!line.includes('"usage"') && !line.includes("compact_boundary")) return size;
  let o: Record<string, any>;
  try {
    o = JSON.parse(line);
  } catch {
    return size;
  }
  if (!o || typeof o !== "object" || o.isSidechain) return size;
  if (o.type === "system" && o.subtype === "compact_boundary") {
    // The pre-compaction size is stale from here on.
    const post = o.compactMetadata?.postTokens;
    return typeof post === "number" ? post : null;
  }
  if (o.type === "assistant") {
    const m = o.message ?? {};
    const u: Usage | undefined = m.usage;
    if (u && m.model !== "<synthetic>") {
      return ["input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"].reduce(
        (sum, k) => sum + (Number(u[k]) || 0),
        0,
      );
    }
  }
  return size;
}

async function readTokens(path: string): Promise<number | null> {
  let size: number | null = null;
  const lines = createInterface({ input: createReadStream(path, { encoding: "utf8" }), crlfDelay: Infinity });
  for await (const line of lines) size = step(size, line);
  return size;
}

/** Locates `<sessionId>.jsonl` under every ~/.claude*\/projects/*, newest first. Paths are cached. */
function createFinder(home: string) {
  const paths = new Map<string, string>();
  async function search(sessionId: string): Promise<string | null> {
    let best: { path: string; mtimeMs: number } | null = null;
    for (const config of (await readdir(home).catch(() => [])).filter((d) => d.startsWith(".claude"))) {
      const projects = join(home, config, "projects");
      for (const project of await readdir(projects).catch(() => [])) {
        const path = join(projects, project, `${sessionId}.jsonl`);
        const info = await stat(path).catch(() => null);
        if (info && (!best || info.mtimeMs > best.mtimeMs)) best = { path, mtimeMs: info.mtimeMs };
      }
    }
    return best?.path ?? null;
  }
  return async function find(sessionId: string): Promise<string | null> {
    const known = paths.get(sessionId);
    if (known && (await stat(known).catch(() => null))) return known;
    const found = await search(sessionId);
    if (found) paths.set(sessionId, found);
    else paths.delete(sessionId);
    return found;
  };
}

/** Finds `<sessionId>.jsonl` under every ~/.claude*\/projects/* and caches results by mtime. */
export function createTranscriptReader(home = homedir()) {
  const cache = new Map<string, { mtimeMs: number; size: number; tokens: number | null }>();

  const find = createFinder(home);

  return async function tokensFor(sessionId: string): Promise<number | null> {
    if (!/^[\w-]+$/.test(sessionId)) return null;
    const path = await find(sessionId);
    if (!path) return null;
    const info = await stat(path);
    const hit = cache.get(path);
    if (hit && hit.mtimeMs === info.mtimeMs && hit.size === info.size) return hit.tokens;
    const tokens = await readTokens(path);
    cache.set(path, { mtimeMs: info.mtimeMs, size: info.size, tokens });
    return tokens;
  };
}

const TAIL_BYTES = 256 * 1024;

/** The text of the last main-thread assistant message in the transcript's tail. */
export function lastAssistantText(lines: Iterable<string>): string | null {
  let text: string | null = null;
  for (const line of lines) {
    if (!line.includes('"assistant"')) continue;
    let o: Record<string, any>;
    try {
      o = JSON.parse(line);
    } catch {
      continue; // The tail's first line is usually cut in half.
    }
    if (o?.type !== "assistant" || o.isSidechain || o.message?.model === "<synthetic>") continue;
    const content = o.message?.content;
    const parts = Array.isArray(content)
      ? content.filter((c: any) => c?.type === "text" && typeof c.text === "string").map((c: any) => c.text as string)
      : typeof content === "string" ? [content] : [];
    const joined = parts.join("\n").trim();
    if (joined) text = joined;
  }
  return text;
}

/** Last assistant text per Claude session, read from the transcript's last 256 KB, cached by mtime. */
export function createLastTextReader(home = homedir()) {
  const cache = new Map<string, { mtimeMs: number; size: number; text: string | null }>();
  const find = createFinder(home);
  return async function lastTextFor(sessionId: string): Promise<string | null> {
    if (!/^[\w-]+$/.test(sessionId)) return null;
    const path = await find(sessionId);
    if (!path) return null;
    const info = await stat(path);
    const hit = cache.get(path);
    if (hit && hit.mtimeMs === info.mtimeMs && hit.size === info.size) return hit.text;
    const handle = await open(path, "r");
    try {
      const length = Math.min(info.size, TAIL_BYTES);
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, info.size - length);
      const text = lastAssistantText(buffer.toString("utf8").split("\n"));
      cache.set(path, { mtimeMs: info.mtimeMs, size: info.size, text });
      return text;
    } finally {
      await handle.close();
    }
  };
}
