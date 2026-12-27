---
name: backup-restore
description: Back up or restore chats, memory, logins and databases.
version: 1.0.0
platforms: [linux]
metadata:
  hermes:
    category: sandbox
    tags: [backup, restore, agents, browser, databases, profiles]
---

## Profile Backup and Restore
Agent profiles hold personas, memories, sessions, skills, etc. The browser
profile holds website logins, etc. When the user asks to back up or restore
"your memory", "your chats", "the agents", or similar, they mean the agent
profiles; "my logins" or "the browser" mean the browser profile. Backup files
sit at the top level of the user's file browser.

The restores and the browser backup stop the browser or the agents to keep the
data consistent; the restores may be cut off without a result even when they
work.
- Do NOT chain a call with another command; run each call on its own.
- Do NOT run a call again to check whether it worked. After a backup, look
  for the new zip in `/worktrees`. After a browser restore, ask the user to
  check their logins.

To back up the browser profile:
```sh
curl -X PUT http://sandbox_mgr:8000/api/v1/browser/backup
```
The backup is named `browser-profile.bkup.<YYYYMMDD-HHMMSS>.zip` (UTC).

To back up the agent profiles:
```sh
curl -X PUT http://sandbox_mgr:8000/api/v1/agents/backup
```
The backup is named `agents-profile.bkup.<YYYYMMDD-HHMMSS>.zip` (UTC).

To restore the browser profile:
```sh
curl -X PUT http://sandbox_mgr:8000/api/v1/browser/restore \
  -H 'Content-Type: application/json' \
  -d '{"name": "<backup-zip-name>"}'
```

To restore the agent profiles, first remind the user that the backup replaces
the current agents, and that they need to set the models and messaging apps
again afterwards. The restore stops every agent, including you, so when
restoring both profiles, restore the browser first:
```sh
curl -X PUT http://sandbox_mgr:8000/api/v1/agents/restore \
  -H 'Content-Type: application/json' \
  -d '{"name": "<backup-zip-name>"}'
```

Use these sandbox management API calls, not `hermes backup`, `hermes import`
or `hermes profile export|import`. A restore through the sandbox management
API stops the agents first and updates the sandbox settings afterwards. The
`hermes` commands do neither, so the data can become inconsistent.

Before any restore, always warn the user that it overwrites the current
profile files, and restore only after they confirm. A browser restore replaces
the current logins; an agent restore replaces the current agents, including
their memories and chats. For this reason, the Sandbox Management Console has
no restore button, except in the dialog that creates a new sandbox, where there
is nothing to overwrite yet.

## Database Backup and Restore
The backup is named `databases.bkup.<YYYYMMDD-HHMMSS>.zip` (UTC). If there
are no user databases, no zip is written.
```sh
curl -X PUT http://sandbox_mgr:8000/api/v1/databases/backup
```

To restore user databases (warn and confirm first; this replaces all current
user databases):
```sh
curl -X PUT http://sandbox_mgr:8000/api/v1/databases/restore \
  -H 'Content-Type: application/json' \
  -d '{"name": "<backup-zip-name>"}'
```

## Checking a Backup
HTTP `202` means the backup continues in the background. HTTP `409` means
another backup of the same kind is already running. List recent backups with
`GET http://sandbox_mgr:8000/api/v1/backups?kind=agents`, substituting
`browser` or `databases` as needed. A `202` on that list means the backup
is still running.
