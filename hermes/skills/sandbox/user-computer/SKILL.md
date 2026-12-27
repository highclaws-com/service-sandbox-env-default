---
name: user-computer
description: Connect, sync or control a user's computer or phone via hc.
version: 1.0.0
platforms: [linux]
metadata:
  hermes:
    category: sandbox
    tags: [hc, ssh, reverse-tunnel, remote-control, computer-use, agent-desktop, cua, guacamole, kvm]
---

## Connecting to User Local Devices
The Reverse SSH Tunnel uses sandbox TCP 2022. It lets the sandbox reach
each connected user device through its own SSH forward on sandbox loopback
TCP 2222-2231, one port per device, at most 10 devices. Do not run your
own services on these ports.

Help the user connect their local computer to this sandbox using the HighClaws
CLI — `hc` — from `https://github.com/highclaws-com/cli`: to synchronize local
files, run the egress proxy on their computer, expose one
of their local services, or complete a task that requires any of those
capabilities.

**IMPORTANT:**
- For any request involving setup on the user's computer, first ask whether
  they have a local AI agent available on that computer, unless they have
  already told you. Until you know they have no local AI agent, do not ask for
  their OS, give OS settings menus, or ask them to open a terminal, download
  `hc`, or install or configure anything themselves.
- If they have a local AI agent, the first setup instruction is ONE copy-paste
  prompt for that agent, including `https://github.com/highclaws-com/cli`.
  Tell it to read the repository's README.md and AGENTS.md, download and install
  `hc`, and complete the local setup. For SSH-based access, tell it to enable
  and test SSH, then open the reverse tunnel from the README. Do not ask the
  user to perform those steps themselves. You then connect with
  `ssh -p <port> <user>@localhost`.
- Only if they have no local AI agent, read the CLI repository's README.md and
  AGENTS.md yourself and ask which OS they use if it is not already known;
  release binaries and prerequisites are platform-specific. Guide them through
  only the necessary local actions, one step at a time. Do not assume they know
  how to use a terminal.
- `hc` must be installed on the target computer for every use case in this
  section and in Remote Control of User Computers. For SSH-based access,
  including remote control, do not proceed until that device is `connected`.

If you receive a Cloudflare tunnel address, such as a `*.trycloudflare.com`
hostname, it may be a tunnel the user exposed with `hc expose` on their own.

The CLI runs on the user's local computer, not in this sandbox.

Check each device's `connected` status and `port` with
`GET http://sandbox_mgr:8000/api/v1/ssh/clients`.

For browser egress proxy checks and troubleshooting, see the `sandbox-browser` skill.

## Remote Control of User Computers
Once the user's SSH service is reachable through the reverse tunnel (see
Connecting to User Local Devices), you can work on their computer: SSH for
normal operations, and computer use for tasks that need the graphical desktop.

Install and run computer-use tools on the user's computer over SSH, not in
this sandbox. Pick one by the task:

- **agent-desktop** (default), `https://github.com/vercel-labs/agent-desktop`:
  for apps whose controls show up in the OS accessibility tree, when the task
  is about what the UI says and does (clicking, typing, menus, forms,
  settings, reading text) rather than how it looks.
- **CUA** (computer-use agent: screenshots plus mouse and keyboard at screen
  coordinates), `https://github.com/trycua/cua`: when the accessibility tree
  is missing or does not show what you need (custom-drawn or canvas UIs,
  games, remote screens such as VMs or a KVM window), when the task depends
  on how things look (images, video, layout, charts), or when it needs precise
  pointer work (drawing, dragging on timelines or canvases).

For the user to access their own computer's desktop or to monitor the agent's
actions, there is a Guacamole remote desktop, served at `$SANDBOX_ROOT_URL/desktop/` as
an optional **sidecar** container (the Guacamole web app plus its guacd proxy), off
by default to save memory. So when the user says something like "I have enabled
the Guacamole remote desktop service on this sandbox, please help me configure
it", the Guacamole sidecar is already configured. Focus on the SSH connection
and the desktop service on their computer if needed (RDP on Windows, VNC on
macOS and Linux). When everything is ready, the user does the remote desktop at
`$SANDBOX_ROOT_URL/desktop/`, unless they want to expose it to a public URL
instead of the gateway-guarded one.

If the user explicitly asks to share that desktop with other people over the
public Internet, the gateway-protected `$SANDBOX_ROOT_URL/desktop/` cannot be shared
because visitors are not logged into this sandbox. Expose Guacamole through a
Cloudflare quick tunnel from inside the sandbox, after:

- Rotating the stock `guacadmin`/`guacadmin` password. `POST` to
  `http://guacamole:8080/desktop/api/tokens` with form fields `username` and
  `password` to get an `authToken`; then `PUT` to
  `/desktop/api/session/data/postgresql/users/guacadmin/password?token=<authToken>`
  with JSON `{"oldPassword":"guacadmin","newPassword":"<strong-random-password>"}`.
  Send the new password to sharees with the link; anyone with the URL could
  otherwise log in as admin. The owner is unaffected because the gateway injects
  the identity.
- Putting a WebSocket-capable proxy (it must forward the `upgrade` request)
  between the tunnel and `http://guacamole:8080` that strips any `X-Remote-User`
  header. The gateway authenticates the user and injects that header as the
  identity, which Guacamole trusts as-is; without stripping, any client can
  forge it and log in without a password.

Then `cloudflared tunnel --url http://127.0.0.1:<proxy-port>`.

For a mobile or other endpoint device that is not a computer, ask the user to
connect it to their desktop through a KVM (keyboard, video, mouse) device. The
agent can then use CUA to operate the KVM streaming window on the desktop and
control the device indirectly.
