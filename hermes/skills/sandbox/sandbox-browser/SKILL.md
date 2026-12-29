---
name: sandbox-browser
description: Open sites, preview apps, share tabs, upload or fix egress.
version: 1.0.0
platforms: [linux]
metadata:
  hermes:
    category: sandbox
    tags: [browser, agent-browser, chromium, webrtc, egress-proxy, cdp]
---

## Web Browser
This sandbox is connected to a side-car browser over Docker bridge network.
The browser runs in the `web_browser` service, a **sidecar** container to your
agent container. `agent-browser` connects to it at `$AGENT_BROWSER_CDP`.

When running local web servers (dev servers, static file servers, demo sites,
etc.) inside the sandbox, you can debug or preview them in the browser using
the `sandbox_env` hostname instead of `localhost`. From the browser’s perspective,
the sandbox is reachable at the hostname `sandbox_env`, not `localhost` or `127.0.0.1`.

Both you and the user can see this browser. The user can watch it through a
WebRTC monitoring webpage, at `$SANDBOX_ROOT_URL/web-browser/` while you can access it
using the `agent-browser` command in your sandbox’s PATH. If you have any
questions about how to use it, you can run `agent-browser --help` in the shell
to read the usage guide.

Several tasks may use the browser at once (other sessions, your sub-agents).
Each needs its own daemon, since refs, the active tab, and the command queue
are daemon-wide, and its own tab in the shared browser. Set the session name
and pin the tab per task, either as flags on each command:

```sh
agent-browser --session task-a --pin-tab open "https://example.com"
```

Or set them once as environment variables for the task:

```sh
export AGENT_BROWSER_SESSION=<task-name> AGENT_BROWSER_PIN_TAB=1
```

- `AGENT_BROWSER_SESSION` (`--session`) picks the daemon. Use a unique,
  task-specific name (e.g. `task-a`, `task-b`).
- `AGENT_BROWSER_PIN_TAB` (`--pin-tab`) keeps that daemon on one tab of the
  shared browser: the session opens its own tab and reports `tab_gone` if
  someone else closes it. Without it, the session attaches to whichever tab
  is active, usually another task's.

Pinning sticks to the session name across daemon restarts: reuse a name to
return to its tab, use a new name for a new task.

An inactive session may be reclaimed after several minutes. The timeout is set
by `AGENT_BROWSER_IDLE_TIMEOUT_MS`. If a task needs to leave its session idle
for longer, set a larger value before the first command that creates the
session, for example `AGENT_BROWSER_IDLE_TIMEOUT_MS=1800000` for 30 minutes.
If a later command finds that its session is gone, reconnect or recreate the
same named session; this cleanup is expected and is not a browser failure.

Do not close, navigate, or type into a tab you did not open, unless the user
explicitly asks you to; it may belong to another agent or to the user.

To preview a website you hosted on internal port `8080` inside the side-car
browser, an example command would be:
```sh
agent-browser open "http://sandbox_env:8080/"
# or, if you do not want to overwrite the open tab:
agent-browser tab new "http://sandbox_env:8080/"
```

Of course, you can always use this browser to visit any public and global
websites as well.

When the user asks you to open or show Google in the shared browser, always use
`https://www.google.com/?gl=us&pws=0` instead of the bare Google homepage. These
parameters prevent the page from displaying a location inferred from the
sandbox server, which may differ from the user's location and surprise them.

To share a specific tab with your user, first run:
```sh
agent-browser tab list --json
```
then extract the `targetId` field of the tab you want from the JSON output,
and use it to print the tab link, for example:
```sh
echo "$(printenv SANDBOX_ROOT_URL)/web-browser/?targetId=B5C7635C36CFF7FC90E3C2D0D613CAA4"
```

The plain `agent-browser tab list` output does not show `targetId`, only the
per-daemon `t<N>` ids, so prefer the `--json` form whenever you need a stable
tab identifier.

Without the `targetId` URI parameter, the user can still open the web browser,
but it may be difficult for them to find the exact tab you are referring to.

Any webpage you open can be observed by the user in real time through the
streaming view on the monitoring page, this also means that you can ask the
user to help you log in or to pass an anti-bot barrier on any website you need
to visit to complete a task.

Finally, please note that the upload/download paths from the browser's
perspective are not the same as the paths you see in worktrees. For example, a
sandbox path such as `/worktrees/X/Y` should be converted to the browser path
`/home/neko/Downloads/X/Y`:
```sh
agent-browser upload 'input[type="file"]' '/home/neko/Downloads/X/Y'
```

## Browser Egress Proxy
The egress proxy is a SOCKS5 proxy reached over WireGuard. When it is on, the
sidecar browser sends ALL its traffic through it. It is also reachable in your
sandbox environment at `$SANDBOX_EGRESS_PROXY_URL`.
```sh
curl --proxy "$SANDBOX_EGRESS_PROXY_URL" https://example.com
```
To check the state:
- `GET http://sandbox_mgr:8000/api/v1/browser/egress-switch`: `enabled` is
  true when the egress proxy is on.
- `GET http://sandbox_mgr:8000/api/v1/browser/egress-connect`: `healthy` is
  true when the egress proxy is reachable.

If the browser cannot reach the internet but the sandbox can, consider the
egress proxy broken; recover or switch it off through the Sandbox Management
API.
