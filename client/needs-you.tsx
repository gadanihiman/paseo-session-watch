import { type PluginScreenProps, useRpc } from "@getpaseo/plugin/client";
import { useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Text, View } from "react-native";
import { age, tokens } from "../shared/format";
import { NEEDS_YOU, type Report, seenRpc, type Session, type Triage } from "../shared/rpc";
import { Button, REPORT_KEY } from "./common";

const TAGS: Record<Triage, string> = {
  permission: "🔐 Permission",
  error: "❌ Error",
  question: "❓ Question",
  unread: "🆕 Finished, unread",
  working: "⏳ Working",
  pr: "👀 Waiting on PR",
  quiet: "💤 Quiet",
};
const ORDER: Triage[] = ["permission", "error", "question", "unread", "working", "pr", "quiet"];

function byUrgency(a: Session, b: Session): number {
  return ORDER.indexOf(a.triage) - ORDER.indexOf(b.triage) || (b.attentionAt ?? "").localeCompare(a.attentionAt ?? "");
}

function groupByProject(sessions: Session[]): Array<[string, Session[]]> {
  const groups = new Map<string, Session[]>();
  for (const s of [...sessions].sort(byUrgency)) groups.set(s.project, [...(groups.get(s.project) ?? []), s]);
  // Projects with the most urgent work first, then the most of it.
  return [...groups].sort(([, a], [, b]) => byUrgency(a[0]!, b[0]!) || b.length - a.length);
}

export function NeedsYouView({ data, theme, navigation }: { data: Report } & Pick<PluginScreenProps, "theme" | "navigation">) {
  const colors = theme.colors;
  const markSeen = useRpc(seenRpc);
  const toast = useToast();
  const queryClient = useQueryClient();
  const seen = useMutation({
    mutationFn: (agentIds: string[]) => markSeen({ agentIds }),
    onSuccess: ({ message }) => (message ? toast.show(message) : undefined),
    onError: (error) => toast.error(String(error)),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: REPORT_KEY }),
  });
  const muted = { color: colors.foregroundMuted, fontSize: 13 };
  const heading = { color: colors.foreground, fontSize: 17, fontWeight: "700" as const };

  const needs = data.sessions.filter((s) => NEEDS_YOU.includes(s.triage));
  const working = data.sessions.filter((s) => s.triage === "working");
  const waiting = data.sessions.filter((s) => s.triage === "pr");
  const quiet = data.sessions.filter((s) => s.triage === "quiet").length;

  function row(s: Session, actions: boolean) {
    const details = [s.shortId, `idle ${age(s.idleHours)}`];
    if (s.size !== null) details.push(tokens(s.size));
    if (s.parentId) details.push("subagent");
    return (
      <View key={s.id} style={{ gap: 4, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.foregroundMuted }}>
        <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "600" }}>{TAGS[s.triage]}</Text>
        <Text style={{ color: colors.foreground, fontSize: 15 }} numberOfLines={2}>{s.title}</Text>
        {s.lastText ? <Text style={muted} numberOfLines={3}>“{s.lastText}”</Text> : null}
        <Text style={muted}>{details.join(" · ")}</Text>
        {actions ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 2 }}>
            {navigation ? <Button label="Open" colors={colors} onPress={() => navigation.openAgent({ agentId: s.id })} /> : null}
            {s.triage === "unread" || s.triage === "question" ? (
              <Button label="Seen" colors={colors} disabled={seen.isPending} onPress={() => seen.mutate([s.id])} />
            ) : null}
          </View>
        ) : null}
      </View>
    );
  }

  function compactList(title: string, sessions: Session[]) {
    if (!sessions.length) return null;
    return (
      <View style={{ gap: 4 }}>
        <Text style={heading}>{title} ({sessions.length})</Text>
        {groupByProject(sessions).map(([project, group]) => (
          <Text key={project} style={muted}>
            <Text style={{ color: colors.foreground }}>{project}</Text>: {group.map((s) => s.title).join(" · ")}
          </Text>
        ))}
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <Text style={muted}>
        🙋 {needs.length} need you · ⏳ {working.length} working · 👀 {waiting.length} waiting on PR · 💤 {quiet} quiet
      </Text>
      {needs.length === 0 ? <Text style={muted}>Nothing needs you right now.</Text> : null}
      {groupByProject(needs).map(([project, group]) => {
        const dismissable = group.filter((s) => s.triage === "unread" || s.triage === "question");
        return (
          <View key={project} style={{ gap: 2 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <Text style={heading}>{project} ({group.length})</Text>
              {dismissable.length > 1 ? (
                <Button label={`Seen all ${dismissable.length}`} colors={colors} disabled={seen.isPending} onPress={() => seen.mutate(dismissable.map((s) => s.id))} />
              ) : null}
            </View>
            {group.map((s) => row(s, true))}
          </View>
        );
      })}
      {compactList("⏳ Working", working)}
      {compactList("👀 Waiting on PR", waiting)}
    </View>
  );
}
