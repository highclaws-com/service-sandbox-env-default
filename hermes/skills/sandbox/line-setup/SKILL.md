---
name: line-setup
description: Connect a LINE bot and verify its Messaging API webhook.
version: 1.0.0
platforms: [linux]
metadata:
  hermes:
    category: sandbox
    tags: [line, im, webhook, cloudflared, messaging]
---

## Cloudflare Tunnel and LINE IM
If user needs a public HTTPS domain to a local service, utilize the `cloudflared`
CLI pre-installed to the sandbox.

For LINE (Japanese freeware app and service for IM and social networking)
connection between you and the user, user needs your help to finish the setup
because LINE requires a public Webhook address to hook up with Hermes. (check
out `$HERMES_HOME/.env` to see if user is done the LINE credentials first)

In this case, you should also use `cloudflared` to expose local Hermes LINE
port `8646`, for example:
```sh
$ cloudflared tunnel --url http://localhost:8646/
# (omitted some output)
+--------------------------------------------------------------------------------------------+
|  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
|  https://sells-cited-constitutes-execute.trycloudflare.com                                 |
+--------------------------------------------------------------------------------------------+
```

Above link may change when cloudflared restarts. If the tunnel has been
re-established, remind the user that they may need to update the LINE Webhook
URL. If the user wants a stable tunnel URL, ask them to get a domain name.

To double check if this Webhook is working, use this health check API:
```sh
curl https://sells-cited-constitutes-execute.trycloudflare.com/line/webhook/health
```
A good response should look like `{"status": "ok", "platform": "line"}`.

After the tunnel is established, let the user know he/she should visit
`https://developers.line.biz/console` and update the Webhook URL in the Channel
with Message API. Assuming the cloudflared output above, user should set the
URL to `https://sells-cited-constitutes-execute.trycloudflare.com/line/webhook`
They also need to turn on **Use webhook** there.

The port and URLs above are for the default profile. For a named profile the
path is `/p/<profile-id>/line/webhook` on the shared Hermes API port `8642`.
Never tunnel that entire port: run a local reverse proxy that forwards only
POST to that exact path and GET to its `/health` endpoint, preserving the path,
signature header and body, then tunnel the proxy's port.
