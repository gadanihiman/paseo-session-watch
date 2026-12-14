import { type PluginScreenProps, useRpc } from "@getpaseo/plugin/client";
import { Loading, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";
import { age, tokens } from "../shared/format";
import { archiveRpc, digestRpc, NEEDS_YOU, type Report, reportRpc, type Session } from "../shared/rpc";
import { Button, freshAdvice, REPORT_KEY, reportInput, useReport } from "./common";
import { NeedsYouView } from "./needs-you";

const GROUPS: Array<{ key: "fresh" | "archive" | "compact"; title: string; hint: string }> = [
  { key: "fresh", title: "🔴 Too big", hint: "" },
  { key: "archive", title: "🗄️ OK to archive", hint: "Idle, not watching a PR, and every child is idle too." },
  { key: "compact", title: "🟡 Run /compact first", hint: "Compact before the next message." },
];

export function MainScreen({ theme, layout, navigation, params }: PluginScreenProps) {
  const colors = theme.colors;
  const getReport = useRpc(reportRpc);
  const archive = useRpc(archiveRpc);
  const digest = useRpc(digestRpc);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [confirmAll, setConfirmAll] = useState(false);
  const [tab, setTab] = useState<"needs" | "cost">(params.tab === "cost" ? "cost" : "needs");
  const report = useReport();
  const refresh = useMutation({
    mutationFn: () => getReport(reportInput(true)),
    onSuccess: (data) => queryClient.setQueryData(REPORT_KEY, data),
    onError: (error) => toast.error(String(error)),
  });
  const archiving = useMutation({
    mutationFn: (agentIds: string[]) => archive({ agentIds }),
    onSuccess: ({ archived, skipped }) => {
      if (archived.length) toast.show(`Archived ${archived.length}`);
      if (skipped.length) toast.error(`Skipped ${skipped.length}: ${skipped[0]!.reason}`);
    },
    onError: (error) => toast.error(String(error)),
    onSettled: () => {
      setConfirmAll(false);
      void queryClient.invalidateQueries({ queryKey: REPORT_KEY });
    },
  });
  const sendDigest = useMutation({
    mutationFn: () => digest({}),
    onSuccess: ({ message }) => toast.show(message),
    onError: (error) => toast.error(String(error)),
  });

  const muted = { color: colors.foregroundMuted, fontSize: 13 };
  const root = { flex: 1, backgroundColor: colors.surface0 };
  if (report.isPending) return <View style={root}><Loading /></View>;
  const data: Report | undefined = refresh.data ?? report.data;
  const busy = archiving.isPending || refresh.isPending;

  function row(s: Session, archivable: boolean) {
    const details = [s.shortId, s.folder, `idle ${age(s.idleHours)}`];
    if (s.busy) details.push(s.status);
    return (
      <View key={s.id} style={{ gap: 6, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.foregroundMuted }}>
        <Text style={{ color: colors.foreground, fontSize: 15 }} numberOfLines={2}>
          <Text style={{ fontWeight: "700" }}>{tokens(s.size)}</Text> {s.title}
        </Text>
        <Text style={muted}>{details.join(" · ")}</Text>
        {s.prWatches ? <Text style={muted}>⚠️ Woken by {s.prWatches} PR watch{s.prWatches > 1 ? "es" : ""}</Text> : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {navigation ? (
            <Button label="Open" colors={colors} onPress={() => navigation.openAgent({ agentId: s.id })} />
          ) : null}
          {archivable ? (
            <Button label="Archive" colors={colors} disabled={busy} onPress={() => archiving.mutate([s.id])} />
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={root} contentContainerStyle={{ padding: layout.compact ? 16 : 24, gap: 16 }}>
      {report.isError && !data ? <Text style={muted}>Could not load sessions: {String(report.error)}</Text> : null}
      {data ? (
        <>
          <Text style={muted}>
            {data.open} open sessions · checked {new Date(data.generatedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Button label="Refresh" colors={colors} disabled={busy} onPress={() => refresh.mutate()} />
            <Button label="Send summary now" colors={colors} disabled={sendDigest.isPending} onPress={() => sendDigest.mutate()} />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Button label={`🙋 Needs you (${data.sessions.filter((s) => NEEDS_YOU.includes(s.triage)).length})`} colors={colors} active={tab === "needs"} onPress={() => setTab("needs")} />
            <Button label={`🧹 Cost & cleanup (${data.fresh.length + data.archive.length})`} colors={colors} active={tab === "cost"} onPress={() => setTab("cost")} />
          </View>
          {tab === "needs" ? <NeedsYouView data={data} theme={theme} navigation={navigation} /> : (
            <View style={{ gap: 16 }}>
          {data.warning ? <Text style={{ color: colors.foreground, fontSize: 13 }}>⚠️ {data.warning}</Text> : null}
          {!data.fresh.length && !data.compact.length && !data.archive.length ? (
            <Text style={muted}>Nothing to do: no large sessions and nothing to archive.</Text>
          ) : null}
          {GROUPS.map(({ key, title, hint }) => {
            const group = data[key];
            if (!group.length) return null;
            return (
              <View key={key} style={{ gap: 4 }}>
                <Text style={{ color: colors.foreground, fontSize: 17, fontWeight: "700" }}>{title} ({group.length})</Text>
                <Text style={muted}>{key === "fresh" ? freshAdvice(data.handoffCommand) : hint}</Text>
                {key === "archive" ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, paddingTop: 4 }}>
                    {confirmAll ? (
                      <>
                        <Button label={`Yes, archive all ${group.length}`} colors={colors} disabled={busy} onPress={() => archiving.mutate(group.map((s) => s.id))} />
                        <Button label="Cancel" colors={colors} onPress={() => setConfirmAll(false)} />
                      </>
                    ) : (
                      <Button label={`Archive all ${group.length}`} colors={colors} disabled={busy} onPress={() => setConfirmAll(true)} />
                    )}
                  </View>
                ) : null}
                {group.map((s) => row(s, key === "archive"))}
              </View>
            );
          })}
            </View>
          )}
        </>
      ) : null}
    </ScrollView>
  );
}
