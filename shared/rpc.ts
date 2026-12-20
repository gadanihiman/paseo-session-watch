import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const triageSchema = z.enum(["permission", "error", "question", "unread", "working", "pr", "quiet"]);
export type Triage = z.infer<typeof triageSchema>;
/** Triage states that need the user. */
export const NEEDS_YOU: readonly Triage[] = ["permission", "error", "question", "unread"];

export const sessionSchema = z.object({
  id: z.string(),
  shortId: z.string(),
  workspaceId: z.string().nullable(),
  title: z.string(),
  folder: z.string(),
  /** The agent's working directory; empty when Paseo has none. */
  cwd: z.string(),
  provider: z.string(),
  status: z.string(),
  busy: z.boolean(),
  idleHours: z.number(),
  /** Context tokens the next message has to send again; null when unknown. */
  size: z.number().nullable(),
  prWatches: z.number(),
  parentId: z.string().nullable(),
  project: z.string(),
  triage: triageSchema,
  /** The agent's last words, one line, for sessions with a readable transcript. */
  lastText: z.string().nullable(),
  /** When Paseo last raised attention (finished, error, permission), ISO time. */
  attentionAt: z.string().nullable(),
});
export type Session = z.infer<typeof sessionSchema>;

export const reportSchema = z.object({
  generatedAt: z.number(),
  open: z.number(),
  /** Every open session, with its triage state. */
  sessions: z.array(sessionSchema),
  /** At or above freshTokens: start a new session. */
  fresh: z.array(sessionSchema),
  /** Between compactTokens and freshTokens: compact first. */
  compact: z.array(sessionSchema),
  /** Safe to archive; also lists heavy ones, so a session appears in one group only. */
  archive: z.array(sessionSchema),
  /** Why archive suggestions are missing, if they are. */
  warning: z.string().nullable(),
  compactTokens: z.number(),
  freshTokens: z.number(),
  composerWarnings: z.boolean(),
  handoffCommand: z.string(),
  /** True when the report shows built-in sample sessions instead of real ones. */
  sample: z.boolean(),
});
export type Report = z.infer<typeof reportSchema>;

export const reportRpc = defineRpc({
  name: "watch.report",
  input: z.object({
    refresh: z.boolean().default(false),
    /** The app's offset from UTC, so the daily summary follows your local time. */
    utcOffsetMinutes: z.number().int().min(-840).max(840).optional(),
  }),
  output: reportSchema,
});

export const archiveRpc = defineRpc({
  name: "watch.archive",
  input: z.object({ agentIds: z.array(z.string()).min(1).max(100) }),
  output: z.object({
    archived: z.array(z.string()),
    skipped: z.array(z.object({ agentId: z.string(), reason: z.string() })),
  }),
});

export const digestRpc = defineRpc({
  name: "watch.digest-now",
  input: z.object({}),
  output: z.object({ message: z.string() }),
});

/** Hide a session from Needs you until Paseo raises attention on it again. */
export const seenRpc = defineRpc({
  name: "watch.seen",
  input: z.object({ agentIds: z.array(z.string()).min(1).max(200) }),
  output: z.object({ message: z.string().nullable() }),
});
