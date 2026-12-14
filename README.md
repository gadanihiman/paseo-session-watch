# Session Watch

A [Paseo](https://paseo.sh) plugin that shows which sessions need you, which are expensive to continue, and which are safe to archive.

![The Session Watch screen with sample sessions](assets/needs-you.png)

## Why

With many agents across many projects, finding the ones that are waiting on you means opening them one by one, and hand-made labels go stale. Long sessions also get expensive quietly: every message re-sends the whole context, and once the prompt cache has expired, one message in a 500k-token session costs about as much as 500k fresh input tokens.

## What it does

- **Needs you**: every session gets a status (Permission, Error, Question, Finished unread, Working, Waiting on PR, Quiet) from signals Paseo already has. Grouped by project, with the agent's last words and a Seen button.
- **Workspace badges**: each sidebar workspace row shows its most urgent status.
- **Cost and cleanup**: sessions too big to continue, sessions to compact, and sessions safe to archive, with Archive buttons that re-check each session first.
- **Composer pill**: a size warning above the composer of every large session.
- **Daily summary**: one notification each morning, in your app's time zone.

No AI model is called, and nothing is archived without your tap. See [OVERVIEW.md](OVERVIEW.md) for the full rules and the data it reads.

## Install

Needs Paseo 0.19.3 or later, with plugins enabled in Settings > Plugins.

    paseo plugin install github:gadanihiman/paseo-session-watch

Then open **Session Watch** in the sidebar. Settings are under Settings > Plugins > Session Watch.

## Limits

- Paseo reports context size only for sessions it has loaded since it started. For other Claude Code sessions the size comes from the transcript; other providers show no size until loaded.
- Question is a guess: the agent's last paragraph contains a question mark. The last reply is read for Claude Code sessions only.
- Seen is kept by the plugin. Paseo's own unread dot is unchanged.
- Paseo has no API for pull request watches, so the plugin reads `change-request-watches.json` from the Paseo home.

## Development

    npm install
    npm run typecheck
    npm test
    paseo plugin install "$PWD"      # once
    paseo plugin reload session-watch

For screenshots, `touch ~/.paseo/plugin-data/session-watch/sample-mode` replaces the real sessions with made-up ones; delete the file to go back.

## License

MIT
