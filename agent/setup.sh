#!/usr/bin/env bash
# Mortar agent installer and checker for Linux and macOS (bash 3.2+).
# Commands: see usage() below. `mortar-agent`, which the setup installs, runs the same ones from any folder.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CONFIG_DIR="${MORTAR_AGENT_HOME:-$HOME/.mortar-agent}"
PROJECT="${COMPOSE_PROJECT_NAME:-mortar-agent}"
COMPOSE_FILE_PATH="$SCRIPT_DIR/deploy/mortar.compose.yml"
# The updater keeps its own newer copy. Anything but a setup must use it, or it would put an old layout back.
if [ "${1:-setup}" != setup ] && [ -f "$CONFIG_DIR/updater/mortar.compose.yml" ]; then
  COMPOSE_FILE_PATH="$CONFIG_DIR/updater/mortar.compose.yml"
fi
HOLD_FILE="$CONFIG_DIR/HOLD"
AGENT_IMAGE="${AGENT_IMAGE:-mortar-agent:local}"
BRIDGE_IMAGE="${BRIDGE_IMAGE:-mortar-bridge:local}"
MIN_FREE_KB=$((5 * 1024 * 1024))

read_env_value() {
  local file="$1" key="$2"
  [ -f "$file" ] || return 0
  awk -F= -v k="$key" '$1 == k { print substr($0, length(k) + 2); exit }' "$file"
}

saved_port="$(read_env_value "$CONFIG_DIR/compose.env" DASHBOARD_PORT)"
DASHBOARD_PORT="${DASHBOARD_PORT:-${saved_port:-9980}}"

compose_cmd() {
  if [ -n "${SETUP_COMPOSE_OVERRIDE:-}" ]; then
    docker compose -p "$PROJECT" --env-file "$CONFIG_DIR/compose.env" \
      -f "$COMPOSE_FILE_PATH" -f "$SETUP_COMPOSE_OVERRIDE" "$@"
  else
    docker compose -p "$PROJECT" --env-file "$CONFIG_DIR/compose.env" \
      -f "$COMPOSE_FILE_PATH" "$@"
  fi
}

is_rootless() {
  docker info --format '{{.SecurityOptions}}' 2>/dev/null | grep -q 'name=rootless'
}

free_kb_for() {
  local target="$1"
  while [ ! -d "$target" ] && [ "$target" != "/" ]; do
    target="$(dirname "$target")"
  done
  df -Pk "$target" 2>/dev/null | awk 'NR==2 { print $4 }'
}

port_in_use() {
  local port="$1"
  if command -v lsof >/dev/null 2>&1; then
    lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1
    return $?
  fi
  if command -v ss >/dev/null 2>&1; then
    ss -tln 2>/dev/null | awk '{ print $4 }' | grep -Eq "(:|\\])${port}$"
    return $?
  fi
  if command -v nc >/dev/null 2>&1; then
    nc -z 127.0.0.1 "$port" >/dev/null 2>&1
    return $?
  fi
  (echo >/dev/tcp/127.0.0.1/"$port") >/dev/null 2>&1
}

stack_owns_port() {
  local port="$1" cid published
  [ -f "$CONFIG_DIR/compose.env" ] || return 1
  cid="$(compose_cmd ps -q net 2>/dev/null || true)"
  [ -n "$cid" ] || return 1
  published="$(docker port "$cid" 9980/tcp 2>/dev/null || true)"
  [ "$published" = "127.0.0.1:${port}" ]
}

# True when version $1 is at least $2 (major.minor).
version_at_least() {
  awk -v have="${1#v}" -v want="$2" 'BEGIN {
    split(have, h, "."); split(want, w, ".")
    exit !(h[1] + 0 > w[1] + 0 || (h[1] + 0 == w[1] + 0 && h[2] + 0 >= w[2] + 0))
  }'
}

json_escape() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  s="${s//$'\r'/\\r}"
  s="${s//$'\n'/\\n}"
  s="${s//$'\t'/\\t}"
  printf '%s' "$s"
}

require_valid_port() {
  case "$DASHBOARD_PORT" in
    ''|*[!0-9]*)
      echo "DASHBOARD_PORT must be a number from 1 to 65535." >&2
      exit 1
      ;;
  esac
  if [ "$DASHBOARD_PORT" -lt 1 ] || [ "$DASHBOARD_PORT" -gt 65535 ]; then
    echo "DASHBOARD_PORT must be a number from 1 to 65535." >&2
    exit 1
  fi
}

check_prereqs() {
  if ! command -v git >/dev/null 2>&1; then
    echo "Git is missing. Install Git and run setup again." >&2
    exit 1
  fi
  if ! command -v docker >/dev/null 2>&1; then
    echo "Docker is missing. Install Docker with Compose and run setup again." >&2
    exit 1
  fi
  if ! docker compose version >/dev/null 2>&1; then
    echo "Docker Compose is missing. Install the Docker Compose plugin and run setup again." >&2
    exit 1
  fi
  if ! docker info >/dev/null 2>&1; then
    echo "Docker is not running. Start Docker and run setup again." >&2
    exit 1
  fi
  # Older ones cannot say which network the dashboard's port belongs to.
  if ! version_at_least "$(docker version --format '{{.Server.Version}}')" 28.0 ||
    ! version_at_least "$(docker compose version --short)" 2.33; then
    echo "Docker is too old. Update to Docker 28 with Compose 2.33 or newer and run setup again." >&2
    exit 1
  fi
  local free_kb
  free_kb="$(free_kb_for "$CONFIG_DIR")"
  if [ -z "$free_kb" ] || [ "$free_kb" -lt "$MIN_FREE_KB" ]; then
    echo "Less than 5 GB of free disk space. Free some space and run setup again." >&2
    exit 1
  fi
  require_valid_port
  if port_in_use "$DASHBOARD_PORT" && ! stack_owns_port "$DASHBOARD_PORT"; then
    echo "Port $DASHBOARD_PORT is already in use. Stop the other program or set DASHBOARD_PORT." >&2
    exit 1
  fi
}

print_login() {
  local link
  need_config
  if [ ! -t 1 ] && [ "${LOGIN_TO_PIPE:-0}" != "1" ]; then
    echo "Run mortar-agent login in a terminal to get the sign-in link."
    return 0
  fi
  link="$(compose_cmd exec -T -e LOGIN_TO_PIPE=1 gateway node dist/src/group/main.js --login)"
  printf '%s\n' "$link"
  if [ -n "${SSH_CONNECTION:-}" ]; then
    local ssh_host
    ssh_host="$(hostname 2>/dev/null || echo 'your-server')"
    echo "From your computer, open an SSH tunnel:"
    echo "  ssh -L ${DASHBOARD_PORT}:127.0.0.1:${DASHBOARD_PORT} $(id -un)@${ssh_host}"
  fi
}

# False when the shared network restarted alone, or after a restart of the machine: both look healthy but hear nothing.
network_is_shared() {
  local svc cid id shared=""
  for svc in net bridge gateway; do
    cid="$(compose_cmd ps -q --status running "$svc" 2>/dev/null)" || return 1
    [ -n "$cid" ] || continue
    id="$(compose_cmd exec -T "$svc" readlink /proc/self/ns/net 2>/dev/null)" || return 1
    [ -n "$id" ] && [ "$id" = "${shared:-$id}" ] || return 1
    shared="$id"
  done
}

cmd_setup() {
  check_prereqs
  umask 077
  mkdir -p "$CONFIG_DIR"
  chmod 700 "$CONFIG_DIR"

  local build_sha
  build_sha="$(git -C "$REPO_ROOT" rev-parse HEAD 2>/dev/null || echo unknown)"

  echo "Building the agent image..."
  docker build -f "$SCRIPT_DIR/deploy/Dockerfile" --build-arg "AIRA_BUILD_SHA=$build_sha" \
    --build-arg "TARGETARCH=$(docker version --format '{{.Server.Arch}}')" -t "$AGENT_IMAGE" "$SCRIPT_DIR"
  # A new bridge image recreates the bridge, which logs in to WhatsApp again, so a person removes the old one first.
  if ! docker image inspect "$BRIDGE_IMAGE" >/dev/null 2>&1; then
    echo "Building the bridge image..."
    docker build -f "$SCRIPT_DIR/deploy/bridge.Dockerfile" -t "$BRIDGE_IMAGE" "$SCRIPT_DIR"
  fi

  local q_user
  if is_rootless; then
    # Under Linux rootless Docker, container uid 0 maps to the host user.
    q_user="0:0"
  else
    q_user="$(id -u):$(id -g)"
  fi

  local -a run_flags
  run_flags=(--rm -i --network none --read-only --cap-drop ALL --security-opt no-new-privileges:true --tmpfs /tmp)
  run_flags+=(-v "$CONFIG_DIR:/cfg" --user "$q_user" --entrypoint node)

  local -a cli_args
  cli_args=(dist/src/setup/cli.js --config-dir /cfg --template /app/config.yml)
  cli_args+=(--host-config-dir "$CONFIG_DIR" --dashboard-port "$DASHBOARD_PORT")
  cli_args+=(--agent-image "$AGENT_IMAGE" --bridge-image "$BRIDGE_IMAGE")

  if [ "${SETUP_NONINTERACTIVE:-0}" = "1" ]; then
    cli_args+=(--noninteractive)
    # Send answers over stdin so secrets never appear in docker inspect, ps, or argv.
    local payload
    payload="{"
    payload="${payload}\"hostConfigDir\":\"$(json_escape "$CONFIG_DIR")\","
    payload="${payload}\"dashboardPort\":$DASHBOARD_PORT,"
    payload="${payload}\"agentImage\":\"$(json_escape "$AGENT_IMAGE")\","
    payload="${payload}\"bridgeImage\":\"$(json_escape "$BRIDGE_IMAGE")\","
    payload="${payload}\"MORTAR_URL\":\"$(json_escape "${MORTAR_URL:-}")\","
    payload="${payload}\"LLM_API_KEY\":\"$(json_escape "${LLM_API_KEY:-}")\","
    payload="${payload}\"TYPESAFE_API_KEY\":\"$(json_escape "${TYPESAFE_API_KEY:-}")\","
    payload="${payload}\"AGENT_BOOKING\":\"$(json_escape "${AGENT_BOOKING:-}")\","
    payload="${payload}\"AGENT_PROFILE\":\"$(json_escape "${AGENT_PROFILE:-}")\""
    payload="${payload}}"
    printf '%s' "$payload" | docker run "${run_flags[@]}" "$AGENT_IMAGE" "${cli_args[@]}"
  else
    if [ -t 0 ] && [ -t 1 ]; then
      run_flags+=(-t)
    fi
    docker run "${run_flags[@]}" "$AGENT_IMAGE" "${cli_args[@]}"
  fi

  chmod 600 "$CONFIG_DIR/compose.env" "$CONFIG_DIR/external.env" "$CONFIG_DIR/internal.env" \
    "$CONFIG_DIR/gateway.env" "$CONFIG_DIR/config.yml" "$CONFIG_DIR/mortar-variables.txt"

  echo "Mortar variables are saved at: $CONFIG_DIR/mortar-variables.txt"
  echo "Copy those six variables into your Mortar server and restart it."

  # Create the named volume via Compose, then copy config.yml so uid 1000 can read it under rootless Docker.
  compose_cmd create external >/dev/null
  local cfg_vol
  cfg_vol="$(docker volume ls \
    --filter "label=com.docker.compose.project=$PROJECT" \
    --filter "label=com.docker.compose.volume=child-config" \
    --format '{{.Name}}' | head -n 1)"
  cfg_vol="${cfg_vol:-${PROJECT}_child-config}"
  docker run --rm -i --network none --user 0:0 -v "${cfg_vol}:/cfg" --entrypoint sh "$AGENT_IMAGE" \
    -c 'cat > /cfg/config.yml && chown 1000:1000 /cfg/config.yml && chmod 0444 /cfg/config.yml' \
    < "$CONFIG_DIR/config.yml"

  echo "Starting services..."
  # Before the wait: a gateway without its network never turns healthy. The volumes stay.
  network_is_shared || compose_cmd rm --stop --force bridge gateway
  compose_cmd up -d --wait
  install_command
  echo "Your sign-in link works once, for 10 minutes:"
  print_login
}

need_config() {
  [ -f "$CONFIG_DIR/compose.env" ] && return 0
  echo "No config found at $CONFIG_DIR. Run ./setup.sh first." >&2
  exit 1
}

# The `mortar-agent` command: this script with this user's settings, for any folder. Another user of the machine runs it
# through sudo, because the keys and Docker belong to this one.
cmd_command() {
  need_config
  local name value
  echo '#!/usr/bin/env bash'
  echo '# Written by setup.sh of the Mortar agent. Run it again after you move the folder.'
  echo 'set -euo pipefail'
  printf 'owner=%q\nscript=%q\n' "$(id -un)" "$SCRIPT_DIR/setup.sh"
  printf 'settings=(MORTAR_AGENT_HOME=%q' "$CONFIG_DIR"
  for name in COMPOSE_PROJECT_NAME DOCKER_HOST XDG_RUNTIME_DIR SETUP_COMPOSE_OVERRIDE; do
    value="$(printenv "$name" || true)"
    [ -z "$value" ] || printf ' %s=%q' "$name" "$value"
  done
  echo ')'
  cat <<'COMMAND'
cd /
run() {
  if [ "$(id -un)" = "$owner" ]; then
    env "${settings[@]}" "${extra[@]}" bash "$script" "$@"
  else
    sudo -u "$owner" -H env "${settings[@]}" "${extra[@]}" bash "$script" "$@"
  fi
}
# Never empty: an old bash takes an empty list for an unset one.
extra=(MORTAR_AGENT_COMMAND=1)
opener=""
if [ -z "${SSH_CONNECTION:-}" ]; then
  if [ "$(uname)" = Darwin ]; then
    opener=open
  elif [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ] && command -v xdg-open >/dev/null 2>&1; then
    opener=xdg-open
  fi
fi
case "${1:-help}" in
  # Alone it must never reach the script without a word: there that means a setup.
  help | -h | --help) run help ;;
  open)
    if [ -n "$opener" ]; then
      extra=(LOGIN_TO_PIPE=1)
      # Not the terminal: sudo-rs suspends a command that can read it while its output is captured.
      link="$(run login </dev/null)"
      # The browser belongs to the person who typed this, never to the bot's user.
      if "$opener" "$link" >/dev/null 2>&1; then
        echo "Opened the dashboard."
        exit 0
      fi
      echo "The browser did not open. Run mortar-agent login." >&2
      exit 1
    fi
    extra=("SSH_CONNECTION=${SSH_CONNECTION:-}")
    run login
    ;;
  login)
    extra=("SSH_CONNECTION=${SSH_CONNECTION:-}")
    run login
    ;;
  status | doctor | logs | reset | hold | resume) run "$@" ;;
  setup)
    echo "Run ./setup.sh in $(dirname "$script") for that." >&2
    exit 1
    ;;
  *)
    run help >&2
    exit 1
    ;;
esac
COMMAND
}

install_command() {
  local bin="${MORTAR_AGENT_BIN:-$HOME/.local/bin}"
  local target="$bin/mortar-agent"
  if [ -e "$target" ] && ! grep -q 'Written by setup.sh of the Mortar agent' "$target"; then
    echo "$target is another program, so the mortar-agent command was not installed." >&2
    return 0
  fi
  mkdir -p "$bin"
  cmd_command > "$target.next"
  chmod 755 "$target.next"
  mv "$target.next" "$target"
  case ":$PATH:" in
    *":$bin:"*) echo "Installed the command: mortar-agent help" ;;
    *) echo "Installed the command: $target help" ;;
  esac
}

cmd_status() {
  need_config
  local svc cid healthy=0 down="" phone version updates issues=0
  for svc in net bridge gateway external internal; do
    cid="$(compose_cmd ps -q "$svc" 2>/dev/null || true)"
    if [ -n "$cid" ] && [ "$(docker inspect --format '{{.State.Health.Status}}' "$cid" 2>/dev/null)" = healthy ]; then
      healthy=$((healthy + 1))
    else
      down="$down $svc"
    fi
  done
  # Only the state and its time leave the container, never the QR code.
  phone="$(compose_cmd exec -T gateway node -e "
    fetch('http://127.0.0.1:3010/link', { signal: AbortSignal.timeout(5000) }).then((r) => r.json()).then(({ state, since }) => {
      const words = String(state).replaceAll('_', ' ')
      const show = (timeZone) => new Date(since).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone })
      let at
      // A host can name its zone in a way that this does not know.
      try { at = show(process.argv[1] || 'UTC') } catch { at = show('UTC') + ' UTC' }
      console.log(words[0].toUpperCase() + words.slice(1) + ' since ' + at)
    }).catch(() => console.log('Unknown'))
  " "$(local_zone)" 2>/dev/null || echo Unknown)"
  cid="$(compose_cmd ps -q gateway 2>/dev/null || true)"
  version="$([ -z "$cid" ] || docker inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$cid" 2>/dev/null | sed -n 's/^AIRA_BUILD_SHA=//p' || true)"
  if [ -e "$HOLD_FILE" ]; then
    updates="Held. mortar-agent resume starts them again"
  elif command -v systemctl >/dev/null 2>&1 && systemctl --user is-active --quiet mortar-compose-updater.timer 2>/dev/null; then
    updates="On"
  else
    updates="Not installed"
  fi
  case "$phone" in Connected*) ;; *) issues=1 ;; esac
  [ -z "$down" ] || issues=1
  echo "WhatsApp  $phone"
  echo "Parts     $healthy of 5 healthy${down:+. Not healthy:$down}"
  echo "Version   $(printf '%.8s' "${version:-unknown}")"
  echo "Updates   $updates"
  return "$issues"
}

local_zone() {
  if [ -n "${TZ:-}" ]; then
    printf '%s' "$TZ"
  elif [ -L /etc/localtime ]; then
    readlink /etc/localtime | sed 's|.*/zoneinfo/||'
  fi
}

# The bridge's own log names people, so it is left out. A long number is hidden in the rest.
cmd_logs() {
  need_config
  local lines="${1:-40}"
  case "$lines" in
    '' | *[!0-9]*) echo "Give a number of lines, such as: mortar-agent logs 100" >&2; exit 1 ;;
  esac
  compose_cmd logs --no-color --tail "$lines" gateway external internal | sed -E 's/[0-9]{7,}/(number hidden)/g'
}

cmd_hold() {
  need_config
  : > "$HOLD_FILE"
  echo "Updates are held. The bot keeps running this version."
}

cmd_resume() {
  need_config
  rm -f "$HOLD_FILE"
  echo "Updates are on again."
}

usage() {
  cat <<'USAGE'
mortar-agent <command>

  open      Open the dashboard, signed in
  login     Print a sign-in link. It works once, for 10 minutes
  status    WhatsApp, the five parts, the version and updates
  doctor    Check every part and say what to do. It changes nothing
  logs [n]  The last n lines of the bot's log, with numbers hidden
  reset     Clear both groups' memory between two walks
  hold      Stop automatic updates
  resume    Start automatic updates again

In the agent folder, ./setup.sh installs or repairs the agent.
USAGE
}

cmd_doctor() {
  local issues=0
  ok() { echo "ok: $1"; }
  fail() { echo "fix: $1"; issues=1; }

  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    ok "Docker and Compose are running"
  else
    fail "Docker or Compose is not running. Start Docker and check again."
    exit 1
  fi

  local free_kb
  free_kb="$(free_kb_for "$CONFIG_DIR")"
  if [ -n "$free_kb" ] && [ "$free_kb" -ge "$MIN_FREE_KB" ]; then
    ok "Free disk space is at least 5 GB"
  else
    fail "Less than 5 GB free. Free disk space."
  fi

  if [ ! -f "$CONFIG_DIR/compose.env" ]; then
    fail "Config is missing at $CONFIG_DIR. Run ./setup.sh."
    exit 1
  fi

  if stack_owns_port "$DASHBOARD_PORT"; then
    ok "Dashboard port $DASHBOARD_PORT belongs to this setup"
  elif port_in_use "$DASHBOARD_PORT"; then
    fail "Port $DASHBOARD_PORT is used by another program. Stop it or change DASHBOARD_PORT."
  else
    fail "Port $DASHBOARD_PORT is not open. Run ./setup.sh."
  fi

  local svc cid state health
  for svc in bridge gateway external internal; do
    cid="$(compose_cmd ps -q "$svc" 2>/dev/null || true)"
    if [ -z "$cid" ]; then
      fail "$svc is not running. Run ./setup.sh."
      continue
    fi
    state="$(docker inspect --format '{{.State.Status}}' "$cid" 2>/dev/null || echo missing)"
    health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$cid" 2>/dev/null || echo missing)"
    if [ "$state" = "running" ] && [ "$health" = "healthy" ]; then
      ok "$svc is healthy"
    else
      fail "$svc is $state ($health). Check its log: docker logs $cid"
    fi
  done

  if network_is_shared; then
    ok "The bridge and the gateway share one network"
  else
    fail "The bridge or the gateway lost the shared network. Run ./setup.sh."
  fi

  check_key() {
    local file="$1" key="$2" label="$3" val
    val="$(read_env_value "$CONFIG_DIR/$file" "$key")"
    if [ -n "$val" ]; then
      ok "$label is present"
    else
      fail "$label is missing in $file. Run ./setup.sh."
    fi
  }
  check_key gateway.env WHATSAPP_INTAKE_KEY "WHATSAPP_INTAKE_KEY"
  check_key gateway.env OWNER_TOKEN "OWNER_TOKEN"
  check_key gateway.env CHILD_TOKEN_EXTERNAL "CHILD_TOKEN_EXTERNAL"
  check_key gateway.env CHILD_TOKEN_INTERNAL "CHILD_TOKEN_INTERNAL"
  check_key external.env MORTAR_KEY "external MORTAR_KEY"
  check_key internal.env MORTAR_KEY "internal MORTAR_KEY"
  check_key external.env LLM_API_KEY "LLM_API_KEY"
  if [ -n "$(read_env_value "$CONFIG_DIR/external.env" TYPESAFE_API_KEY)" ]; then
    ok "TYPESAFE_API_KEY is present"
  else
    ok "TYPESAFE_API_KEY is not set (Auto effort uses Normal, no notes kept)"
  fi

  local scope res
  for scope in external internal; do
    res="$(compose_cmd exec -T "$scope" node -e '
      const url = process.env.MORTAR_MCP_URL;
      const key = process.env.MORTAR_KEY;
      if (!url || !key) { console.log("missing"); process.exit(0); }
      fetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "accept": "application/json, text/event-stream",
          "authorization": "Bearer " + key
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
        signal: AbortSignal.timeout(8000),
        redirect: "error"
      }).then(async r => {
        // A sign-in page also answers 200, so the answer must list the tools.
        if (r.status !== 200) return console.log(String(r.status));
        const text = await r.text();
        const line = text.split("\n").find(l => l.startsWith("data:"));
        const tools = JSON.parse(line ? line.slice(5) : text).result.tools;
        console.log(tools.length > 0 && tools.every(t => typeof t.name === "string") ? "200" : "not Mortar");
      }).catch(() => console.log("unreachable"));
    ' 2>/dev/null || echo "error")"
    case "$res" in
      200) ok "$scope Mortar read key accepted" ;;
      401|403) fail "$scope Mortar read key rejected ($res). Update it on Mortar and restart Mortar." ;;
      missing) fail "$scope Mortar key or URL missing. Run ./setup.sh." ;;
      *) fail "$scope cannot reach Mortar ($res). Check MORTAR_URL and network." ;;
    esac
  done

  res="$(compose_cmd exec -T gateway node -e '
    const fs = require("node:fs");
    const yaml = require("yaml");
    const cfg = yaml.parse(fs.readFileSync(process.env.GROUP_CONFIG, "utf8"));
    fetch(cfg.mortar, {
      method: "POST",
      headers: { "content-type": "application/json", "authorization": "Bearer " + (process.env.WHATSAPP_INTAKE_KEY || "") },
      body: "{}",
      redirect: "error",
      signal: AbortSignal.timeout(8000)
    }).then(r => console.log(String(r.status))).catch(() => console.log("unreachable"));
  ' 2>/dev/null || echo "error")"
  case "$res" in
    401|403) fail "Intake key rejected ($res). Update WHATSAPP_INTAKE_KEY on Mortar." ;;
    400|415|422) ok "Mortar intake reached (cannot fully verify WHATSAPP_INTAKE_KEY without filing a message)" ;;
    *) fail "Mortar intake check inconclusive ($res). Cannot verify WHATSAPP_INTAKE_KEY without filing a message." ;;
  esac

  res="$(compose_cmd exec -T external node -e '
    const fs = require("node:fs");
    const yaml = require("yaml");
    const cfg = yaml.parse(fs.readFileSync(process.env.AIRA_CONFIG || "/cfg/config.yml", "utf8"));
    const main = cfg.llm.main;
    const key = process.env.LLM_API_KEY || "";
    const base = String(main.baseUrl || "").replace(/\/+$/, "");
    const anthropic = main.provider === "anthropic";
    const url = anthropic ? base + "/v1/messages" : base + "/chat/completions";
    const headers = anthropic
      ? { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" }
      : { "content-type": "application/json", "authorization": "Bearer " + key };
    const body = anthropic
      ? { model: main.model, max_tokens: 1, messages: [{ role: "user", content: "hi" }] }
      : { model: main.model, max_tokens: 1, messages: [{ role: "user", content: "hi" }] };
    fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal: AbortSignal.timeout(10000), redirect: "error" })
      .then(async r => {
        if (r.status !== 200) return console.log(String(r.status));
        const body = await r.json();
        const answered = anthropic ? body.type === "message" && Array.isArray(body.content) : Array.isArray(body.choices) && body.choices.length > 0;
        console.log(answered ? "200" : "not a model");
      })
      .catch(() => console.log("unreachable"));
  ' 2>/dev/null || echo "error")"
  case "$res" in
    200) ok "Model request succeeded" ;;
    401|403) fail "Model key rejected ($res). Update LLM_API_KEY in external.env and internal.env." ;;
    *) fail "Model check failed ($res). Check LLM_API_KEY and network." ;;
  esac

  res="$(compose_cmd exec -T gateway node -e '
    fetch("http://127.0.0.1:3010/link", { signal: AbortSignal.timeout(5000) })
      .then(r => r.json())
      .then(d => console.log(d.state || "unknown"))
      .catch(() => console.log("unreachable"));
  ' 2>/dev/null || echo "error")"
  case "$res" in
    connected) ok "Phone is connected" ;;
    not_linked) fail "Phone is not linked. Open the Phone page and press Link." ;;
    waiting_for_scan) fail "Phone is waiting for a QR scan. Open the Phone page." ;;
    disconnected|refused|stopped) fail "Phone is $res. Open the Phone page to check or press Try Again." ;;
    *) fail "Phone state could not be read ($res)." ;;
  esac

  res="$(compose_cmd exec -T gateway node -e '
    const fs = require("node:fs");
    const yaml = require("yaml");
    const cfg = yaml.parse(fs.readFileSync(process.env.GROUP_CONFIG, "utf8"));
    const scopes = new Set((cfg.groups || []).map(g => g.scope));
    const ext = scopes.has("external"), intl = scopes.has("internal");
    console.log(ext && intl ? "both" : ext ? "external" : intl ? "internal" : "none");
  ' 2>/dev/null || echo "error")"
  case "$res" in
    both) ok "Both groups are chosen" ;;
    external) fail "Internal group is not chosen yet. Open the Chats page." ;;
    internal) fail "External group is not chosen yet. Open the Chats page." ;;
    none) fail "Neither group is chosen yet. Open the Chats page." ;;
    *) fail "Group config could not be read ($res)." ;;
  esac

  if [ "$issues" -ne 0 ]; then
    exit 1
  fi
}

# Between two walks: both memories and the name codes go, and the groups, members, settings and login stay.
cmd_reset() {
  need_config
  # However this ends, also on Ctrl+C, the gateway starts again.
  trap 'compose_cmd up -d --no-deps --wait gateway >/dev/null 2>&1 || { echo "The gateway did not start. Run ./setup.sh." >&2; exit 1; }' EXIT
  trap 'exit 130' INT TERM
  compose_cmd stop gateway >/dev/null 2>&1
  if ! compose_cmd run --rm --no-deps -T gateway node dist/src/group/main.js --reset 2>/dev/null; then
    echo "Not everything was cleared. Run mortar-agent doctor, then try again." >&2
    exit 1
  fi
}

cmd="${1:-setup}"
case "$cmd" in
  setup) cmd_setup ;;
  doctor) cmd_doctor ;;
  login) print_login ;;
  reset) cmd_reset ;;
  status) cmd_status ;;
  logs) cmd_logs "${2:-}" ;;
  hold) cmd_hold ;;
  resume) cmd_resume ;;
  command) cmd_command ;;
  help | -h | --help) usage ;;
  *)
    usage >&2
    exit 1
    ;;
esac
