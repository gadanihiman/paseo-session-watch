// What each session needs from the user, from signals Paseo already has. No AI.
import type { Session, Triage } from "../shared/rpc.ts";

export interface Signals {
  status: string;
  busy: boolean;
  pendingPermissions: number;
  requiresAttention: boolean;
  attentionReason: string | null;
  attentionAt: string | null;
  prWatches: number;
  lastText: string | null;
  isChild: boolean;
}

/** `seenAt`: the attention time the user dismissed, if any. */
export function triage(s: Signals, seenAt: string | null): Triage {
  if (s.pendingPermissions > 0 || s.attentionReason === "permission") return "permission";
  if (s.status === "error" || (s.requiresAttention && s.attentionReason === "error")) return "error";
  if (s.busy) return "working";
  const dismissed = seenAt !== null && seenAt === s.attentionAt;
  // A finished subagent reports to its parent; only blocked subagents need the user.
  if (s.requiresAttention && !dismissed && !s.isChild) return asksQuestion(s.lastText) ? "question" : "unread";
  if (s.prWatches > 0) return "pr";
  return "quiet";
}

/** The reply's last paragraph asks something (URLs and inline code ignored). */
export function asksQuestion(text: string | null): boolean {
  if (!text) return false;
  const paragraphs = text.trim().split(/\n\s*\n/).filter((p) => p.trim());
  const last = (paragraphs.at(-1) ?? "").replace(/`[^`]*`/g, "").replace(/https?:\/\/\S+/g, "");
  return last.includes("?");
}
