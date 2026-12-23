#!/bin/sh
set -e
export HOME=/home/dsh
export DSH_HOME=/home/dsh/.dsh
mkdir -p "$DSH_HOME/profiles"
rm -rf "$DSH_HOME/profiles/qqbot"
cp -r /home/dsh/profile-template/qqbot "$DSH_HOME/profiles/qqbot"

if [ -z "$DEEPSEEK_API_KEY" ] || [ -z "$QQBOT_APP_SECRET" ]; then
  echo "missing secrets: DEEPSEEK_API_KEY / QQBOT_APP_SECRET" >&2
  exit 1
fi
umask 077
printf 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: "%s"\n' "$DEEPSEEK_API_KEY" > "$DSH_HOME/.credentials.yaml"
sed -i "s|__QQBOT_APP_SECRET__|$QQBOT_APP_SECRET|g" "$DSH_HOME/profiles/qqbot/cordis.patch.yml"
if [ -n "$GITHUB_TOKEN" ]; then echo "github token: present"; else echo "github token: not set" >&2; fi

node /app/health.mjs &
exec dsh --profile qqbot
