---
name: password-vaults
description: Log in with saved passwords from 1Password or Bitwarden.
version: 1.0.0
platforms: [linux]
metadata:
  hermes:
    category: sandbox
    tags: [passwords, 1password, bitwarden, op, bw, vault, login, auth]
---

## Password Vaults
Password vaults your profile can use (`OnePassword` = `op`,
`Bitwarden` = `bw`; both CLIs are installed regardless):
```sh
curl -s "http://sandbox_mgr:8000/api/v1/passwords?profile=<your-profile-id>"
```
If none is listed, ask the user to connect one under Password Vaults in the
Sandbox Management Console and grant you access.

Below is an example to log in to `grafana.example.com`.

Find the item's id (and, for `op`, its vault; `bw list items` includes
passwords, so print only id and name):
```sh
op item list | grep -i grafana
# prefer --nointeraction for bw, or it hangs when the session expires
bw list items --search grafana --nointeraction | jq '.[] | {id, name}'
```

Read the password if `op` is enabled (for Bitwarden: `pw=$(bw get password <id> --nointeraction)`):
```sh
pw=$(op item get <id> --vault <vault> --fields password --reveal 2>/dev/null)
```

For a plain username/password form, prefer `auth login`: it fills and submits
in one step, so the password never reaches you. Save once, reuse later:
```sh
export AGENT_BROWSER_SESSION=grafana AGENT_BROWSER_PIN_TAB=1
# save the login encrypted under the name "grafana"
printf '%s' "$pw" | agent-browser auth save grafana --password-stdin \
  --url "https://grafana.example.com/login" --username app_admin
# open the URL, guess the user/password fields and submit button, fill, click
agent-browser auth login grafana
# if a field isn't found, pass its selectors:
agent-browser auth login grafana --username-selector 'input[name="user"]' \
  --password-selector 'input[name="password"]' \
  --submit-selector 'button[type="submit"]'
```

For forms `auth login` cannot handle, e.g. two-step logins (email, "Next",
then password), fill them yourself (`$pw` works for any other command too,
e.g. `SSHPASS="$pw" sshpass -e ssh ...`):
```sh
agent-browser fill 'input[name="user"]' 'app_admin'
agent-browser find role button click --name Next
agent-browser fill 'input[name="password"]' "$pw"
agent-browser click 'button[type="submit"]'
```

After submitting, check the login worked, not by exit code or output: run
`agent-browser snapshot` (the page structure) and look for signed-in-only
elements, e.g., an account name or logout link. Check it before `get url`,
which may show the password.

Run `unset pw` when done.
