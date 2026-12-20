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
- **Needs-you feed** (opt-in): the Needs you list written to a JSON file every minute, for a dashboard to read.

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

## Needs-you feed

Off by default. In Settings > Plugins > Session Watch, set **Export Needs-you feed to path** to an absolute path or one starting with `~/`, for example `~/.local/state/dashboard/feeds/session-watch.json`. Every minute, and whenever the screen refreshes, Session Watch replaces that file (write to a temporary file, then rename) with:

```json
{
  "version": 1,
  "source": "session-watch",
  "generatedAt": "2026-12-20T03:00:00.000Z",
  "items": [
    {
      "key": "agent:<agent id>",
      "kind": "agent",
      "title": "Fix the login bug",
      "needsMe": true,
      "reason": "Asked a question: Shall I deploy it now?",
      "status": "question",
      "priority": 1,
      "cwd": "/home/you/projects/web-app",
      "updatedAt": "2026-12-20T02:58:00.000Z",
      "payload": { "agentId": "…", "shortId": "…", "workspaceId": "…", "provider": "claude", "project": "web-app", "lastText": "…" }
    }
  ]
}
```

- `items` holds the sessions on the Needs you list: Permission, Error, Question, and Finished unread. Sessions you marked as seen are left out. An empty list still gets a fresh `generatedAt`, so a reader can tell "nothing needs you" from "the plugin stopped".
- `status` is the Needs you status; `priority` is 1 for blocked sessions and questions, 2 for finished ones (0 urgent … 3 info).
- `updatedAt` is when Paseo last raised attention on the session.
- `cwd` and `updatedAt` are left out when Paseo has none.

Clear the path to stop writing. The last file stays where it is; its `generatedAt` shows how old it is.

## Development

    npm install
    npm run typecheck
    npm test
    paseo plugin install "$PWD"      # once
    paseo plugin reload session-watch

For screenshots, `touch ~/.paseo/plugin-data/session-watch/sample-mode` replaces the real sessions with made-up ones; delete the file to go back.

## License

MIT
