import type { PluginClientContext, PluginSidebarItemProps, PluginWorkspaceRowBadgeItemProps } from "@getpaseo/plugin/client";
import { SidebarRow, WorkspaceRowBadge, type WorkspaceRowBadgeTone } from "@getpaseo/plugin/client/ui";
import { Text } from "react-native";
import { useReport } from "./client/common";
import { startComposerPills } from "./client/pills";
import { MainScreen } from "./client/screen";
import { SettingsScreen } from "./client/settings";
import { workspaceTriage } from "./shared/format";
import { NEEDS_YOU, type Triage } from "./shared/rpc";

function WatchItem({ currentScreen, openScreen, theme }: PluginSidebarItemProps) {
  const report = useReport(2 * 60_000);
  const count = report.data?.sessions.filter((s) => NEEDS_YOU.includes(s.triage)).length ?? 0;
  return (
    <SidebarRow
      icon="Gauge"
      active={currentScreen?.screenId === "main"}
      onPress={() => openScreen({ screenId: "main" })}
      trailing={count ? <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{count}</Text> : undefined}
    />
  );
}

/** Working and quiet get no badge: Paseo's own ring already shows a running agent. */
const BADGES: Partial<Record<Triage, { label: string; tone: WorkspaceRowBadgeTone }>> = {
  permission: { label: "Permission", tone: "danger" },
  error: { label: "Error", tone: "danger" },
  question: { label: "Question", tone: "warning" },
  unread: { label: "Needs you", tone: "warning" },
  pr: { label: "Waiting on PR", tone: "info" },
};

function StatusBadge({ workspaceId }: PluginWorkspaceRowBadgeItemProps) {
  const report = useReport(2 * 60_000);
  const sessions = report.data?.sessions.filter((s) => s.workspaceId === workspaceId) ?? [];
  const badge = BADGES[workspaceTriage(sessions)];
  return badge ? <WorkspaceRowBadge label={badge.label} tone={badge.tone} /> : null;
}

export default function contribute(client: PluginClientContext) {
  client.addScreen({ id: "main", title: "Session Watch", Component: MainScreen });
  client.addSidebarHeaderItem({ id: "main", title: "Session Watch", Component: WatchItem });
  client.addWorkspaceRowBadgeItem({ id: "status", title: "Session status", icon: "Bell", Component: StatusBadge });
  client.addSettingsScreen({ id: "settings", title: "Session Watch", icon: "Gauge", Component: SettingsScreen });
  client.addCommandCenterItem({
    id: "open",
    title: "Open Session Watch",
    icon: "Gauge",
    context: "global",
    onSelect({ openScreen }) {
      openScreen({ screenId: "main" });
    },
  });
  return startComposerPills(client);
}
