// Made-up sessions for screenshots. Shown only while plugin-data/session-watch/sample-mode exists.
import type { Session, Triage } from "../shared/rpc.ts";
import { triage } from "./triage.ts";

type Row = [title: string, project: string, size: number | null, idleHours: number, kind: Triage | "finished", lastText: string | null];

const ROWS: Row[] = [
  ["Add CSV export to the reports page", "web-app", 182_000, 0.4, "finished", "The export works for all three report types. Should I also add it to the admin dashboard?"],
  ["Fix flaky checkout integration test", "web-app", 96_000, 1.2, "finished", "The test was racing the payment mock. Fixed and ran it 50 times without a failure."],
  ["Migrate settings screen to the new design system", "web-app", 412_000, 30, "quiet", null],
  ["Rotate staging database credentials", "infra", 54_000, 0.1, "permission", "I need to run the rotation script against staging."],
  ["Upgrade the Terraform AWS provider", "infra", 131_000, 0.2, "working", null],
  ["Write API docs for webhooks", "api", 74_000, 2.5, "error", "The run stopped: the provider returned an overloaded error."],
  ["Add rate limits to the public API", "api", 238_000, 5, "pr", null],
  ["Spike: evaluate queue libraries", "api", 351_000, 80, "quiet", null],
  ["Clean up old feature flags", "web-app", 41_000, 120, "quiet", null],
];

export function sampleSessions(now: number, seen: Record<string, string>): Session[] {
  return ROWS.map(([title, project, size, idleHours, kind, lastText], i) => {
    const id = `sample-${String(i).padStart(2, "0")}-0000-0000-0000-000000000000`;
    const attentionAt = ["finished", "permission", "error"].includes(kind)
      ? new Date(now - idleHours * 3_600_000).toISOString()
      : null;
    const busy = kind === "working";
    return {
      id,
      shortId: `s${i}${"abcdef"[i % 6]}${(i * 7919).toString(16).padStart(4, "0")}`.slice(0, 7),
      workspaceId: null,
      title,
      folder: project,
      cwd: `/sample/${project}`,
      provider: i === 5 ? "codex" : "claude",
      status: kind === "error" ? "error" : busy ? "running" : "idle",
      busy,
      idleHours,
      size,
      prWatches: kind === "pr" ? 1 : 0,
      parentId: null,
      project,
      lastText,
      attentionAt,
      triage: triage(
        {
          status: kind === "error" ? "error" : busy ? "running" : "idle",
          busy,
          pendingPermissions: kind === "permission" ? 1 : 0,
          requiresAttention: attentionAt !== null,
          attentionReason: kind === "finished" ? "finished" : kind === "permission" ? "permission" : kind === "error" ? "error" : null,
          attentionAt,
          prWatches: kind === "pr" ? 1 : 0,
          lastText,
          isChild: false,
        },
        seen[id] ?? null,
      ),
    };
  });
}
