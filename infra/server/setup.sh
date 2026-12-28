#!/bin/bash
# Prepares a server with Debian or Ubuntu for this store: Docker, Node.js and Git, then the service
# that does what the owners ask for in the admin. Started by `./moduler setup --server`. What is
# there already stays, so it can run again at any time.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
# What the service has too: a Node.js that only the shell of a user knows does not count.
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
export DEBIAN_FRONTEND=noninteractive

say() { printf '\n%s\n' "$1"; }
stop() {
  printf '\n%s\n' "$1" >&2
  exit 1
}

# shellcheck source=/dev/null
. /etc/os-release 2>/dev/null || true
case "${ID:-}" in
  debian | ubuntu) ;;
  *) stop "This command is for Debian and Ubuntu. On another system, install Docker with Compose,
Node.js and Git yourself: the guide \"Operations\" says how." ;;
esac
[ -d /run/systemd/system ] || stop "This server does not run systemd, which starts the services."
# The folder goes in the files of systemd, which read some characters in their own way.
[[ $root =~ ^[A-Za-z0-9/._-]+$ ]] ||
  stop "Move the store to a folder whose path only has letters, numbers, dots and dashes: $root"

if [ "$(id -u)" != 0 ]; then
  command -v sudo >/dev/null || stop "Run this command as root: this server has no sudo."
  say "This installs programs, so it may ask for your password."
  exec sudo -- bash "${BASH_SOURCE[0]}"
fi

# The commands and the service run as the one who has the folder.
user=$(stat --format %U "$root")
[ "$user" != UNKNOWN ] || stop "The folder $root belongs to nobody: give it to a user first."

add_repository() { # <name> <address of its key> <fingerprint of its key> <address and suites>
  local key="/etc/apt/keyrings/$1.asc" found
  install -m 0755 -d /etc/apt/keyrings
  curl --fail --silent --show-error --location "$2" --output "$key"
  found=$(gpg --quiet --show-keys --with-colons "$key" | awk -F: '$1 == "fpr" { print $10; exit }')
  if [ "$found" != "$3" ]; then
    rm "$key"
    stop "The key of $2 is not the one that was expected. Nothing of it was installed."
  fi
  chmod a+r "$key"
  echo "deb [arch=$(dpkg --print-architecture) signed-by=$key] $4" >"/etc/apt/sources.list.d/$1.list"
  apt-get update -qq
}

say "Looking for what is missing"
apt-get update -qq
apt-get install -y -qq ca-certificates curl git gpg >/dev/null

if docker compose version >/dev/null 2>&1; then
  echo "Docker is there."
elif command -v docker >/dev/null; then
  stop "This server has a Docker without Compose, and other programs may use it. Add its Compose
plugin, or remove it, then run this command again."
else
  say "Installing Docker"
  add_repository docker "https://download.docker.com/linux/$ID/gpg" \
    9DC858229FC7DD38854AE2D88D81803C0EBFCD88 \
    "https://download.docker.com/linux/$ID $VERSION_CODENAME stable"
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin \
    docker-compose-plugin >/dev/null
fi
systemctl enable --now --quiet docker

# The commands are in TypeScript, which only the recent versions run by themselves.
if node -e 'process.exit(process.features.typescript ? 0 : 1)' 2>/dev/null; then
  echo "Node.js is there."
else
  say "Installing Node.js"
  major=$(cut -d. -f1 "$root/.nvmrc")
  add_repository nodesource https://deb.nodesource.com/gpgkey/nodesource.gpg.key \
    6F71F525282841EEDAF851B42F59B5F99B1BE0B4 \
    "https://deb.nodesource.com/node_$major.x nodistro main"
  apt-get install -y -qq nodejs >/dev/null
fi

is_new_member=false
if [[ $user != root && " $(id -nG "$user") " != *" docker "* ]]; then
  usermod --append --groups docker "$user"
  is_new_member=true
fi

say "Letting the admin of the store ask for modules, themes and updates"
name="moduler-$(systemd-escape --path "$root")"
units=/etc/systemd/system
cat >"$units/$name.service" <<UNIT
[Unit]
Description=Does what the admin of the store in $root asks for
Wants=network-online.target
After=network-online.target docker.service
# A request that cannot be deleted must not start it for ever.
StartLimitIntervalSec=60
StartLimitBurst=20

[Service]
Type=oneshot
User=$user
WorkingDirectory=$root
ExecStart=/usr/bin/env node infra/server/apply.mjs
UNIT
cat >"$units/$name.path" <<UNIT
[Unit]
Description=Waits for the admin of the store in $root

[Path]
PathExistsGlob=$root/local/state/apply/requests/*.json

[Install]
WantedBy=paths.target
UNIT
cat >"$units/$name.timer" <<UNIT
[Unit]
Description=Looks for new versions of the modules of the store in $root, at night

[Timer]
# The script knows when the night of the store is, and stops at once the rest of the time.
OnCalendar=hourly
RandomizedDelaySec=5min

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
# The first run gives the admin its list of modules, and installs what the commands need.
runuser --user "$user" -- node "$root/infra/server/apply.mjs" ||
  echo "npm did not answer: the admin will have the list of the modules later."
systemctl enable --quiet "$name.path" "$name.timer"
systemctl restart "$name.path" "$name.timer"

say "The server is ready."
if $is_new_member; then
  echo "Close this session and connect again, so that $user can use Docker."
fi
echo "Next: ./moduler setup --store"
