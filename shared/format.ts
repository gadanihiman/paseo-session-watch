import type { Session, Triage } from "./rpc";

export function tokens(n: number | null): string {
  return n === null ? "size unknown" : `${Math.round(n / 1000)}k`;
}

export function age(hours: number): string {
  return hours >= 48 ? `${Math.round(hours / 24)}d` : `${Math.round(hours)}h`;
}

export const LABELS: Record<Triage, string> = {
  permission: "Permission",
  error: "Error",
  question: "Question",
  unread: "Unread",
  working: "Working",
  pr: "Waiting on PR",
  quiet: "Quiet",
};

/** The most urgent state among a workspace's sessions. */
export function workspaceTriage(sessions: Session[]): Triage {
  const order: Triage[] = ["permission", "error", "question", "unread", "working", "pr", "quiet"];
  return sessions.reduce<Triage>((best, s) => (order.indexOf(s.triage) < order.indexOf(best) ? s.triage : best), "quiet");
}
