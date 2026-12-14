// A warning pill above the composer of every large session, so the cost shows before sending.
import type { PluginButtonContentProps, PluginButtonRegistration, PluginClientContext } from "@getpaseo/plugin/client";
import { Text, View } from "react-native";
import { age, tokens } from "../shared/format";
import { type Report, reportRpc, type Session } from "../shared/rpc";
import { freshAdvice, reportInput } from "./common";

const POLL_MS = 2 * 60_000;

function advice(s: Session, report: Report): string {
  if ((s.size ?? 0) >= report.freshTokens) {
    return `Each message here re-sends about ${tokens(s.size)} tokens, more once the prompt cache has expired. ${freshAdvice(report.handoffCommand, s.shortId)}`;
  }
  return `This session carries ${tokens(s.size)} tokens of context. Run /compact before the next message.`;
}

function content(s: Session, report: Report) {
  return function Content({ theme }: PluginButtonContentProps) {
    return (
      <View style={{ padding: 16, gap: 8, maxWidth: 360, backgroundColor: theme.colors.surface0 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 15, fontWeight: "700" }}>
          {tokens(s.size)} context · idle {age(s.idleHours)}
        </Text>
        <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>{advice(s, report)}</Text>
      </View>
    );
  };
}

export function startComposerPills(client: PluginClientContext): () => void {
  const pills = new Map<string, { registration: PluginButtonRegistration; label: string }>();
  let stopped = false;

  async function poll() {
    let report: Report;
    try {
      report = await client.rpc(reportRpc, reportInput(false));
    } catch {
      return; // Host offline or plugin reloading: keep the current pills.
    }
    if (stopped) return;
    const big = report.composerWarnings
      ? [...report.fresh, ...report.compact, ...report.archive].filter(
          (s) => s.workspaceId && (s.size ?? 0) >= report.compactTokens,
        )
      : [];
    const wanted = new Set(big.map((s) => s.id));
    for (const [id, pill] of pills) {
      if (!wanted.has(id)) {
        pill.registration.remove();
        pills.delete(id);
      }
    }
    for (const s of big) {
      const label = `${tokens(s.size)} context`;
      const button = {
        title: `Large session: ${label}`,
        label,
        icon: "Gauge",
        behavior: { kind: "popover" as const, Content: content(s, report) },
      };
      const existing = pills.get(s.id);
      if (existing) {
        if (existing.label !== label) existing.registration.update(button);
        existing.label = label;
        continue;
      }
      pills.set(s.id, {
        label,
        registration: client.addComposerPill({ id: `size-${s.id}`, workspaceId: s.workspaceId!, agentId: s.id, button }),
      });
    }
  }

  void poll();
  const timer = setInterval(() => void poll(), POLL_MS);
  return () => {
    stopped = true;
    clearInterval(timer);
    for (const pill of pills.values()) pill.registration.remove();
    pills.clear();
  };
}
