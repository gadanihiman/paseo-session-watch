import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { paseoHome } from "./collect.ts";

export interface State {
  /** Local day of the last digest, "YYYY-MM-DD". */
  lastDigestDay: string | null;
  /** agentId -> the attention time the user marked as seen. */
  seen?: Record<string, string>;
  /** The Paseo app's offset from UTC in hours, as last reported by a client. */
  appUtcOffsetHours?: number;
}

export const dataDir = () => join(paseoHome(), "plugin-data", "session-watch");
const path = () => join(paseoHome(), "plugin-data", "session-watch", "state.json");

export async function loadState(): Promise<State | null> {
  try {
    return JSON.parse(await readFile(path(), "utf8")) as State;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function saveState(state: State): Promise<void> {
  const file = path();
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(`${file}.tmp`, JSON.stringify(state), { mode: 0o600 });
  await rename(`${file}.tmp`, file);
}
