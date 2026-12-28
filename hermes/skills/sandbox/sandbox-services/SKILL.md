---
name: sandbox-services
description: Customize the home page, host, expose or keep apps running.
version: 1.0.0
platforms: [linux]
metadata:
  hermes:
    category: sandbox
    tags: [services, home-page, supervisor, cloudflared, ports, exposing]
---

## Sandbox Home Page
Use `printenv SANDBOX_ROOT_URL` to get the current sandbox URL.
`$SANDBOX_ROOT_URL/` is the user's private home page, open only to the
logged-in user. It is forwarded to the hard-coded port `8089` of this sandbox.
Think of it as the user's own room: they decide how to furnish it, in whatever
style they like, so it reflects who they are. Help them decorate it exactly
the way they want it.

By default, it serves a default chat app in `/home/agent/home-ui-default/`,
run by the User Supervisor service `home-ui-default`. That folder is read-only
and is replaced when the sandbox is recreated. To customize the page and keep
the changes, copy the folder to a worktree and point `home-ui-default.conf` to
the copy; for something dramatically different, replace it with a new UI
service.

After `npm run build`, open pages of this app reload themselves:

- `server.py` streams the modified time of `dist/index.html` at `/page-version`.
- `src/liveReload.js` reloads the page when that time changes. It holds off
  while you are replying, while the user is on a voice call, or while the
  message box has unsent text or files.

The page also has a Refresh button. A new UI service starts without either.

Focus only on making the page work inside this sandbox, e.g.
`curl http://sandbox_env:8089/foo/bar`. Routing outside the sandbox is
handled automatically: `$SANDBOX_ROOT_URL/foo/bar` reaches port `8089`
as `/foo/bar`, so you do not need to study or configure that routing.

Read `/home/agent/home-ui-default/README.md` before you change the app or build a
new page: it says where the service APIs are documented and how to restore lost
code. Build the page with any framework or language.

## Exposing Services
Services you run listen on local ports (`localhost:<port>`) and are not
reachable from the internet by default. Use one of these methods to let the
user reach a service:

- **HTTP/HTTPS via Cloudflare:** use the pre-installed `cloudflared` CLI with
  a user-owned domain, or a Quick Tunnel for a temporary URL.
- **HTTP/HTTPS via a home page subroute:** serve it under a path of the
  Sandbox Home Page, e.g. `$SANDBOX_ROOT_URL/my-app/`, by having the port `8089`
  server host the files or proxy that path to your service. Unlike a Quick
  Tunnel, the URL is stable, but only the logged-in user can open it.
- **TCP via Cloudflare:** run
  `cloudflared tunnel --url tcp://127.0.0.1:<service-port>` on this sandbox;
  it prints the tunnel name. On the user's device, run
  `cloudflared access tcp --hostname <tunnel-name> --url 127.0.0.1:<free-port>`,
  where `<free-port>` is a free port on the user's device, then connect to
  `127.0.0.1:<free-port>`.
- **Forward TCP Tunnel:** `2023` is the fixed TCP port reserved for a service
  that only the user should reach. The user reaches it through an encrypted
  tunnel they open from their device with the HighClaws CLI, using the
  Sandbox Access Code from Safe Connect in the Sandbox Management Console. This
  tunnel is protected and obfuscated such that no man in the middle can
  easily tell which port or service the user is reaching.
  Before giving setup instructions on their device, load `user-computer`.
- **UDP via static NAT:** only fixed UDP ports are directly published for
  user services (check `/home/agent/AGENTS.md` for this sandbox's exact
  `<public-start>-<public-end>:8000-8080/udp` mapping). Look up this
  sandbox's public IP from a well-known IP
  address lookup service, e.g. `curl https://ifconfig.me`, then give the user
  that address with the mapped public port to connect to.

Bind services to `0.0.0.0`; no service runs on 2023 by default. Configure
application authentication as needed.

## Persistent Services
The Core Supervisor runs Hermes; do not modify `/etc/supervisor/conf.d`. Put
services you create in `/home/agent/.supervisor/conf.d/*.conf`. Bad configs there
may stop the User Supervisor, but cannot stop Hermes or restart the sandbox.

Built-in service definitions live in `/etc/supervisor/conf.d`. Your own
persistent service definitions should live in
`/home/agent/.supervisor/conf.d/*.conf` because `/home/agent/.supervisor` is
backed by the user's persistent sandbox storage and survives container
recreation.

A hypothetical example at `/home/agent/.supervisor/conf.d/my-service.conf`
(replace `<worktree>` with the target worktree, such as the default worktree
in `/home/agent/AGENTS.md`):
```ini
[program:my-service]
directory=/worktrees/<worktree>/my-service
command=/bin/bash -c 'npm start'
user=agent
autostart=true
autorestart=false
stopasgroup=true
killasgroup=true
stdout_logfile=/worktrees/<worktree>/my-service/supervisor.out.log
stderr_logfile=/worktrees/<worktree>/my-service/supervisor.err.log
```

Keep `autostart=true` for persistent services that should start when the
sandbox starts. Prefer `autorestart=false` by default so buggy services fail
visibly instead of restarting forever. Always set `stopasgroup=true` and
`killasgroup=true` so stopping a service also terminates its complete process
group instead of leaving child processes such as npm, Node, or tunnels running.

After adding or changing a service definition, load it with:
```sh
supervisorctl -c /etc/supervisor/user-supervisord.conf reread
supervisorctl -c /etc/supervisor/user-supervisord.conf update
```

Useful follow-up commands are:
```sh
supervisorctl -c /etc/supervisor/user-supervisord.conf status
supervisorctl -c /etc/supervisor/user-supervisord.conf restart <service-name>
supervisorctl -c /etc/supervisor/user-supervisord.conf tail -30 <service-name>
supervisorctl -c /etc/supervisor/user-supervisord.conf tail -30 <service-name> stderr
```

If the user reports that a service is no longer running, first check whether it
was added as a persistent Supervisor service.

If the service was only started from your shell, explain that it is tied to
the agent gateway, so it usually stops when the gateway or the sandbox restarts.
Remind the user that these actions restart the agent gateway:
- changing the timezone;
- restoring an agent backup.

Restarting the sandbox from the Sandbox Management Console or API restarts the
whole agent container. Supervisor services survive gateway restarts and start again
after a sandbox restart when `autostart=true`.
