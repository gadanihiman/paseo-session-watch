import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const watchSettings = defineSettings({
  id: "session-watch",
  scope: "host",
  version: 1,
  schema: z.object({
    /** Context size that earns a "run /compact first" warning. */
    compactTokens: z.number().int().min(1).default(150_000),
    /** Context size that earns a "start a new session" warning. */
    freshTokens: z.number().int().min(1).default(300_000),
    /** Idle hours before a session is suggested for archiving. */
    archiveIdleHours: z.number().int().min(1).default(72),
    /** Idle hours before a session at or above freshTokens is suggested for archiving. */
    archiveHeavyIdleHours: z.number().int().min(1).default(24),
    /** Send a daily summary notification. */
    digestEnabled: z.boolean().default(true),
    /** Local hour (0-23) of the daily summary. */
    digestHour: z.number().int().min(0).max(23).default(8),
    /** Offset from UTC used for digestHour; null follows the time zone of your Paseo app. */
    utcOffsetHours: z.number().min(-12).max(14).nullable().default(null),
    /** A slash command that continues a session in a new one, e.g. a handoff skill. Empty: none. */
    handoffCommand: z.string().max(40).default(""),
    /** Show a warning pill above the composer of a large session. */
    composerWarnings: z.boolean().default(true),
    /**
     * Write the Needs-you list to this JSON file every minute, for dashboards that read files
     * (e.g. ~/.local/state/dashboard/feeds/session-watch.json). Empty: off.
     */
    needsYouFeedPath: z
      .string()
      .max(500)
      .refine((p) => p.trim() === "" || p.trim().startsWith("/") || p.trim().startsWith("~/"), "Use an absolute path or one starting with ~/")
      .default(""),
  }),
});

export type WatchSettings = ReturnType<typeof watchSettings.schema.parse>;
