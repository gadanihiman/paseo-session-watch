import { type PluginSurfaceProps, useSettings } from "@getpaseo/plugin/client";
import {
  Loading,
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsSection,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Text, View } from "react-native";
import { watchSettings, type WatchSettings } from "../shared/settings";

type NumberKey = "compactTokens" | "freshTokens" | "archiveIdleHours" | "archiveHeavyIdleHours" | "digestHour";
type DraftKey = NumberKey | "utcOffsetHours" | "handoffCommand" | "needsYouFeedPath";

const FIELDS: Array<{ key: NumberKey; label: string; hint?: string }> = [
  { key: "compactTokens", label: "Suggest /compact from (tokens)" },
  { key: "freshTokens", label: "Suggest a new session from (tokens)" },
  { key: "archiveIdleHours", label: "Suggest archiving after idle (hours)" },
  { key: "archiveHeavyIdleHours", label: "…or, for sessions over the new-session size (hours)" },
  { key: "digestHour", label: "Daily summary hour (0-23)" },
];

export function SettingsScreen({ theme }: PluginSurfaceProps) {
  const settings = useSettings(watchSettings);
  const toast = useToast();
  const [draft, setDraft] = useState<Partial<Record<DraftKey, string>>>({});
  // Inputs keep their own text, so a reset remounts them with the new values.
  const [generation, setGeneration] = useState(0);
  const root = { flex: 1, backgroundColor: theme.colors.surface0 };

  if (settings.status === "loading") return <View style={root}><Loading /></View>;
  if (settings.status !== "ready") {
    return (
      <View style={[root, { padding: 16 }]}>
        <Text style={{ color: theme.colors.foreground }}>These settings cannot be read.</Text>
        <SettingsAction label="Restore defaults" actionLabel="Reset" onPress={() => void settings.reset()} />
      </View>
    );
  }
  const { values, revision, saving } = settings;

  async function save(next: WatchSettings) {
    const parsed = watchSettings.schema.safeParse(next);
    if (!parsed.success) {
      const badPath = parsed.error.issues.some((issue) => issue.path[0] === "needsYouFeedPath");
      return toast.error(badPath ? "Feed path: use an absolute path or ~/" : "Check the numbers");
    }
    if (await settings.save(parsed.data as typeof values, revision)) toast.show("Saved");
    else toast.error("Could not save");
  }

  return (
    <ScrollView style={root} contentContainerStyle={{ padding: 16, gap: 16 }}>
      <SettingsSection title="Session Watch">
        <SettingsCard>
          <SettingsSwitch
            label="Daily summary notification"
            value={values.digestEnabled}
            disabled={saving}
            onValueChange={(digestEnabled) => void save({ ...values, digestEnabled })}
          />
          <SettingsSwitch
            label="Warning pill above large sessions' composer"
            value={values.composerWarnings}
            disabled={saving}
            onValueChange={(composerWarnings) => void save({ ...values, composerWarnings })}
          />
          {FIELDS.map(({ key, label, hint }) => (
            <SettingsInput
              key={`${key}-${generation}`}
              label={label}
              hint={hint}
              initialValue={String(values[key])}
              onChangeText={(text) => setDraft((current) => ({ ...current, [key]: text }))}
            />
          ))}
          <SettingsInput
            key={`utc-${generation}`}
            label="Your offset from UTC (hours)"
            hint="Leave empty to follow the time zone of your Paseo app."
            initialValue={values.utcOffsetHours === null ? "" : String(values.utcOffsetHours)}
            onChangeText={(text) => setDraft((current) => ({ ...current, utcOffsetHours: text }))}
          />
          <SettingsInput
            key={`handoff-${generation}`}
            label="Handoff command (optional)"
            hint="A slash command that continues a session in a new one. Too-big sessions suggest it with their ID."
            initialValue={values.handoffCommand}
            onChangeText={(text) => setDraft((current) => ({ ...current, handoffCommand: text }))}
          />
          <SettingsInput
            key={`feed-${generation}`}
            label="Export Needs-you feed to path (optional)"
            hint="Writes the Needs-you list to this JSON file every minute, for dashboards that read files. Use an absolute path or ~/. Empty: off."
            initialValue={values.needsYouFeedPath}
            onChangeText={(text) => setDraft((current) => ({ ...current, needsYouFeedPath: text }))}
          />
          <SettingsAction
            label="Save changes"
            actionLabel="Save"
            disabled={saving}
            onPress={() => {
              const next = { ...values };
              for (const { key } of FIELDS) if (draft[key] !== undefined) next[key] = Number(draft[key]);
              if (draft.utcOffsetHours !== undefined) {
                next.utcOffsetHours = draft.utcOffsetHours.trim() === "" ? null : Number(draft.utcOffsetHours);
              }
              if (draft.handoffCommand !== undefined) next.handoffCommand = draft.handoffCommand.trim();
              if (draft.needsYouFeedPath !== undefined) next.needsYouFeedPath = draft.needsYouFeedPath.trim();
              void save(next);
            }}
          />
          <SettingsAction
            label="Restore defaults"
            actionLabel="Reset"
            disabled={saving}
            onPress={() =>
              void settings.reset().then(() => {
                setDraft({});
                setGeneration((value) => value + 1);
              })
            }
          />
        </SettingsCard>
      </SettingsSection>
    </ScrollView>
  );
}
