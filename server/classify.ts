// Pure rules: which sessions are expensive to continue, and which are safe to archive.
import type { Report, Session } from "../shared/rpc.ts";
import { tokens } from "../shared/format.ts";
import type { WatchSettings } from "../shared/settings.ts";

export type Rules = Pick<WatchSettings, "compactTokens" | "freshTokens" | "archiveIdleHours" | "archiveHeavyIdleHours">;
export type Groups = Pick<Report, "fresh" | "compact" | "archive">;

/** `canArchive` false (e.g. PR watches unreadable) means nothing is suggested for archiving. */
export function classify(sessions: Session[], rules: Rules, canArchive = true): Groups {
  const stale = (s: Session) => {
    const heavy = (s.size ?? 0) >= rules.freshTokens;
    const need = heavy ? rules.archiveHeavyIdleHours : rules.archiveIdleHours;
    return canArchive && !s.busy && s.prWatches === 0 && s.idleHours >= need;
  };
  const ok = new Set(sessions.filter(stale).map((s) => s.id));
  // Archiving a parent also archives its children, so every descendant must be stale too.
  for (let changed = true; changed; ) {
    changed = false;
    for (const s of sessions) {
      if (!ok.has(s.id) && s.parentId && ok.has(s.parentId)) {
        ok.delete(s.parentId);
        changed = true;
      }
    }
  }
  const bySize = [...sessions].sort((a, b) => (b.size ?? 0) - (a.size ?? 0));
  const rest = bySize.filter((s) => !ok.has(s.id));
  return {
    fresh: rest.filter((s) => (s.size ?? 0) >= rules.freshTokens),
    compact: rest.filter((s) => (s.size ?? 0) >= rules.compactTokens && (s.size ?? 0) < rules.freshTokens),
    archive: bySize.filter((s) => ok.has(s.id)),
  };
}

/** Every descendant of `id` (children, grandchildren, ...). */
export function descendants(sessions: Session[], id: string): Session[] {
  const out: Session[] = [];
  const queue = [id];
  const seen = new Set(queue);
  while (queue.length) {
    const parent = queue.shift()!;
    for (const s of sessions) {
      if (s.parentId === parent && !seen.has(s.id)) {
        seen.add(s.id);
        out.push(s);
        queue.push(s.id);
      }
    }
  }
  return out;
}

/** Notification body; null when nothing is worth reporting. */
export function summary(groups: Groups, needsYou = 0): string | null {
  const parts: string[] = [];
  if (needsYou) parts.push(`🙋 ${needsYou} need you`);
  if (groups.fresh.length) parts.push(`🔴 ${groups.fresh.length} too big`);
  if (groups.archive.length) parts.push(`🗄️ ${groups.archive.length} to archive`);
  if (groups.compact.length) parts.push(`🟡 ${groups.compact.length} to compact`);
  if (!parts.length) return null;
  const top = groups.fresh[0] ?? groups.compact[0];
  return parts.join(" · ") + (top ? `\nBiggest: ${tokens(top.size)} ${top.title}` : "");
}
