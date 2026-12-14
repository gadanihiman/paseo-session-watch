import { type PluginScreenProps, useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { Pressable, Text } from "react-native";
import { reportRpc } from "../shared/rpc";

export type Colors = PluginScreenProps["theme"]["colors"];
export const REPORT_KEY = ["session-watch", "report"];

export function Button({ label, onPress, colors, disabled, active }: {
  label: string;
  onPress(): void;
  colors: Colors;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled), selected: Boolean(active) }}
      disabled={disabled}
      onPress={onPress}
      style={{
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 6,
        borderWidth: active ? 2 : 1,
        borderColor: active ? colors.foreground : colors.foregroundMuted,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: active ? "700" : "400" }}>{label}</Text>
    </Pressable>
  );
}

/** Report request with this device's UTC offset, so the daily summary follows local time. */
export function reportInput(refresh: boolean) {
  return { refresh, utcOffsetMinutes: -new Date().getTimezoneOffset() };
}

/** What to do with a session too big to continue. */
export function freshAdvice(handoffCommand: string, shortId?: string): string {
  return handoffCommand
    ? `Start a new session and type ${handoffCommand} ${shortId ?? "ID"} instead.`
    : "Start a new session with a short summary of where the work stands instead.";
}

/** The shared report query: every sidebar badge and screen reads the same cached copy. */
export function useReport(refetchInterval = 60_000) {
  const getReport = useRpc(reportRpc);
  return useQuery({ queryKey: REPORT_KEY, queryFn: () => getReport(reportInput(false)), refetchInterval });
}
