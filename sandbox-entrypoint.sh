#!/bin/sh
set -eu

mkdir -p \
    /run/sshd \
    /home/agent/.hermes/profiles \
    /home/agent/profile-staging \
    /home/agent/.supervisor/conf.d \
    /var/log/supervisor
chown -R agent:agent /home/agent/.supervisor

# Do not use chown -R on /home/agent/.hermes. Persisted Hermes dirs can grow
# large. Also, Docker creates missing bind-mount source dirs as root:root, so
# fix the mountpoint directories Hermes need write to.
chown agent:agent \
    /home/agent/.hermes \
    /home/agent/.hermes/.env \
    /home/agent/.hermes/config.yaml \
    /home/agent/.hermes/SOUL.md \
    /home/agent/.hermes/profiles \
    /home/agent/profile-staging || true

# A missing marker means this is a fresh provision. Reset profiles before
# gateways start so a local test cannot reuse the previous sandbox's agents.
if [ ! -f /home/agent/.hermes/provision_callback_completed ]; then
    rm -rf /home/agent/.hermes/profiles/*
    rm -f /home/agent/.hermes/profile.yaml
    runuser -u agent -- env HOME=/home/agent copy-hermes-init.sh --seed /home/agent/.hermes
    # Seed the default home page as a normal user service. Never overwrite an
    # existing one: the user may have customized it or restored it from backup.
    if [ ! -e /home/agent/.supervisor/conf.d/home-ui-default.conf ]; then
        install -o agent -g agent -m 0644 \
            /etc/supervisor/user-conf.d/home-ui-default.conf \
            /home/agent/.supervisor/conf.d/
    fi
fi

# How each app/sandbox_env_default/hermes/ entry reaches the sandbox:
#   AGENTS.md  provisioner -> /home/agent/AGENTS.md
#   fork/      image -> /home/agent/hermes
#   skills/    image -> /home/agent/hermes-init/skills, not copied: every agent
#              reads it there through `skills.external_dirs` in config.yaml
#   the rest   image -> /home/agent/hermes-init/, then copy-hermes-init.sh
#              copies it to:
#     hooks/, plugins/  every agent, on every start
#     SOUL.md, config.yaml  every new agent
#     env, cron job         the initial default agent only
runuser -u agent -- env HOME=/home/agent copy-hermes-init.sh --only-bundled-files

if [ ! -f /home/agent/AGENTS.md ]; then
    echo "Missing required file: /home/agent/AGENTS.md" >&2
    exit 1
fi

chown agent:agent /home/agent/AGENTS.md

# Do not use chmod -R on /worktrees. User worktrees can contain many files;
# only the root and immediate worktree dirs need write/search permission for
# normal sandbox startup.
for path in /worktrees /worktrees/* /worktrees/.[!.]* /worktrees/..?*; do
    [ -e "$path" ] || continue
    [ -d "$path" ] || continue
    chmod u+rwx "$path" || true
done

# Start the Core Supervisor as PID 1.
exec /usr/bin/supervisord -c /etc/supervisor/core-supervisord.conf
