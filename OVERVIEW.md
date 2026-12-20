# Session Watch

Session Watch shows which Paseo sessions need you, which are expensive to continue, and which are safe to archive. It uses signals Paseo already has. It calls no AI model and changes nothing about how your agents run.

## Needs you

Every open session gets a status:

- **Permission** or **Error**: the session is blocked.
- **Question**: the turn finished, you have not opened it, and the agent's last paragraph asks something.
- **Finished, unread**: the turn finished and you have not opened it.
- **Working** and **Waiting on PR**: nothing to do yet.

The Needs you tab groups these by project, shows the agent's last words, and opens a session in one tap. **Seen** hides a session until Paseo raises attention on it again. Each workspace row in the sidebar gets a badge with its most urgent status, and the sidebar item counts what needs you. A finished subagent reports to its parent, so a subagent is listed only when it is blocked.

## Cost and cleanup

Every message in a long session sends the whole context again. Once the prompt cache has expired, one message in a 500k-token session costs about as much as 500k fresh input tokens.

- **Too big**: sessions at or above 300k tokens of context. Start a new session instead.
- **Run /compact first**: sessions between 150k and 300k tokens.
- **OK to archive**: sessions idle for 3 days, or 1 day when they are too big. Running sessions, sessions waiting for a permission, sessions watching a pull request, and parents of a session still in use are never listed.

A pill above the composer of every large session shows its size and what to do. The screen archives one session or every listed one, and checks each session again right before archiving it. Nothing is archived without your tap.

## Daily summary

A notification each morning counts what needs you and what to clean up, and opens the Session Watch screen.

## How sizes are measured

For sessions Paseo has loaded since it started, Session Watch uses the context size Paseo reports. For other Claude Code sessions, it reads the prompt tokens of the last API call from the session transcript in `~/.claude*/projects`. Sessions of other providers that Paseo has not loaded show no size and are judged by idle time only.

## Settings

Settings > Plugins > Session Watch sets the token and idle thresholds, the hour of the daily summary, and whether the composer pills are shown. The summary follows the time zone of your Paseo app unless you set a UTC offset. If you use a slash command that continues work in a new session, enter it as the handoff command, and too-big sessions suggest it with their ID.

**Export Needs-you feed to path** is off by default. Set it to a file path and Session Watch writes the Needs you list to that JSON file every minute, so a dashboard on the same machine can show it without calling Paseo. The format is in the README.

## Data and permissions

Session Watch runs on the machine Paseo runs on and sends nothing outside Paseo. It reads:

- the session list, through the Paseo SDK;
- Claude Code transcripts in your home directory: the token counts, and the last 256 KB to show the agent's last reply. It does not read your prompts;
- Paseo's `change-request-watches.json`, to find sessions watching a pull request. If that file cannot be read, nothing is suggested for archiving.

It writes its own state, such as the sessions you marked as seen, under `plugin-data/session-watch` in the Paseo home. When you set a feed path, it also writes the Needs you list (titles, working directories, the agent's last words) to that one file, readable only by your user.

Paseo gives plugins its API only while a hook or a request is running. After the daemon restarts, the daily summary and the feed wait for the first agent turn, terminal, or app connection.

Requires Paseo 0.19.3 or later. Works on Linux and macOS.
