#!/usr/bin/env bash
# End-to-end proof for D5 on a clean Compose project using fake-bridge.mjs and loopback stubs.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
AGENT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
PROJECT="${COMPOSE_PROJECT_NAME:-mortar-d5b}"
PORT="${DASHBOARD_PORT:-19980}"
OVERRIDE="$SCRIPT_DIR/empty-machine.override.yml"
COMPOSE_FILE="$AGENT_DIR/deploy/mortar.compose.yml"
export AGENT_IMAGE="${AGENT_IMAGE:-mortar-agent:proof}" BRIDGE_IMAGE="${BRIDGE_IMAGE:-mortar-bridge:proof}"
# This proof deletes its project at the end, so a project that exists, or a Docker that cannot say, stops it here.
for kind in container volume network; do
  found="$(docker "$kind" ls -q $([ "$kind" = container ] && echo -a) --filter "label=com.docker.compose.project=$PROJECT")"
  [ -z "$found" ] || { echo "Project $PROJECT already exists. Choose a new name." >&2; exit 1; }
done
TEST_HOME="$(mktemp -d "${TMPDIR:-/tmp}/mortar-empty-XXXXXX")"

cleanup() {
  local code=$?
  if [ "$code" -ne 0 ] && [ -f "$TEST_HOME/compose.env" ]; then
    # Made-up data only, so the logs are safe to print.
    for svc in bridge gateway external internal; do
      echo "--- $svc" >&2
      cid="$(compose ps -aq "$svc" 2>/dev/null)" || continue
      [ -n "$cid" ] || continue
      docker inspect --format '{{.State.Status}} restarts={{.RestartCount}}{{range .State.Health.Log}}{{"\n"}}health exit={{.ExitCode}} {{.Output}}{{end}}' "$cid" >&2 || true
      docker logs --tail 15 "$cid" >&2 || true
    done
  fi
  if [ -f "$TEST_HOME/compose.env" ]; then
    docker compose -p "$PROJECT" --env-file "$TEST_HOME/compose.env" -f "$COMPOSE_FILE" -f "$OVERRIDE" down -v >/dev/null 2>&1 || true
  else
    docker compose -p "$PROJECT" -f "$COMPOSE_FILE" -f "$OVERRIDE" down -v >/dev/null 2>&1 || true
  fi
  rm -rf "$TEST_HOME"
}
trap cleanup EXIT

compose() {
  docker compose -p "$PROJECT" --env-file "$TEST_HOME/compose.env" -f "$COMPOSE_FILE" -f "$OVERRIDE" "$@"
}

# Point the child config at the loopback stub and disable the judge so setup runs offline.
umask 077
chmod 700 "$TEST_HOME"
sed \
  -e "s|hostDataDir: ''|hostDataDir: '/data'|" \
  -e "s|baseUrl: 'https://api.anthropic.com'|baseUrl: 'http://127.0.0.1:18080'|" \
  -e "s|model: 'jev-latest'|model: ''|" \
  "$AGENT_DIR/config.yml" > "$TEST_HOME/config.yml"
chmod 600 "$TEST_HOME/config.yml"

echo "1. Running setup.sh non-interactively..."
MODEL_KEY="made-up-model-key"
run_setup() {
  env MORTAR_AGENT_HOME="$TEST_HOME" MORTAR_AGENT_BIN="$TEST_HOME/bin" COMPOSE_PROJECT_NAME="$PROJECT" DASHBOARD_PORT="$PORT" \
    SETUP_NONINTERACTIVE=1 SETUP_COMPOSE_OVERRIDE="$OVERRIDE" bash "$AGENT_DIR/setup.sh" "$@"
}
MORTAR_URL="https://mortar.invalid" LLM_API_KEY="$MODEL_KEY" TYPESAFE_API_KEY="" \
  AGENT_BOOKING="BK-9009" AGENT_PROFILE="sales-nurul-aina" run_setup setup | tee "$TEST_HOME/setup.out"
if grep -q "#code=" "$TEST_HOME/setup.out"; then echo "FAIL: setup printed a sign-in link into a pipe" >&2; exit 1; fi

echo "2. Checking all four services are healthy..."
for svc in bridge gateway external internal; do
  cid="$(compose ps -q "$svc")"
  [ -n "$cid" ] || { echo "missing container for $svc" >&2; exit 1; }
  health="$(docker inspect --format '{{.State.Health.Status}}' "$cid")"
  [ "$health" = "healthy" ] || { echo "$svc is $health" >&2; exit 1; }
done

echo "3. Checking network isolation from inside each child and gateway..."
assert_blocked() {
  local from="$1" url="$2"
  if compose exec -T "$from" node -e "fetch('$url',{signal:AbortSignal.timeout(2000)}).then(()=>process.exit(0)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    echo "FAIL: $from unexpectedly reached $url" >&2
    exit 1
  fi
}
assert_reachable() {
  local from="$1" url="$2"
  if ! compose exec -T "$from" node -e "fetch('$url',{signal:AbortSignal.timeout(3000)}).then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1; then
    echo "FAIL: $from could not reach $url" >&2
    exit 1
  fi
}

assert_blocked external http://internal:9881/health
assert_blocked external http://internal:9890/owner-api/core/health
assert_blocked external http://bridge:3010/health
assert_blocked external http://dashboard:9980/overview
assert_blocked external http://bridge:9980/overview
assert_blocked external http://net:9980/overview
assert_blocked external http://net:3010/health
assert_reachable external http://127.0.0.1:18080/health

assert_blocked internal http://external:9881/health
assert_blocked internal http://external:9890/owner-api/core/health
assert_blocked internal http://bridge:3010/health
assert_blocked internal http://dashboard:9980/overview
assert_blocked internal http://bridge:9980/overview
assert_blocked internal http://net:9980/overview
assert_blocked internal http://net:3010/health
assert_reachable internal http://127.0.0.1:18080/health

assert_reachable gateway http://external:9881/health
assert_reachable gateway http://external:9890/owner-api/core/health
assert_reachable gateway http://internal:9881/health
assert_reachable gateway http://internal:9890/owner-api/core/health
assert_reachable gateway http://127.0.0.1:3010/health
assert_reachable gateway http://127.0.0.1:18080/health

echo "4. Checking bridge is not recreated when gateway or children are recreated..."
bridge_before="$(docker inspect --format '{{.Id}} {{.State.StartedAt}}' "$(compose ps -q bridge)")"
# The stand-ins live in the children's networks, so they are recreated together.
compose up -d --force-recreate --no-deps --wait gateway external internal stub-external stub-internal >/dev/null
bridge_after="$(docker inspect --format '{{.Id}} {{.State.StartedAt}}' "$(compose ps -q bridge)")"
[ "$bridge_before" = "$bridge_after" ] || { echo "FAIL: bridge was recreated" >&2; exit 1; }

echo "5. Checking host dashboard port and single-use sign-in link..."
login_link="$(LOGIN_TO_PIPE=1 SSH_CONNECTION="" run_setup login)"
login_code="${login_link#*#code=}"
[ -n "$login_code" ] && [ "$login_code" != "$login_link" ] || { echo "FAIL: missing #code= in login link" >&2; exit 1; }

exchange_out="$(node -e "
  const base = 'http://127.0.0.1:$PORT';
  const code = process.argv[1];
  (async () => {
    const first = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code })
    });
    if (first.status !== 200) { console.error('first login status ' + first.status); process.exit(1); }
    const data = await first.json();
    const second = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code })
    });
    if (second.status < 400) { console.error('second login unexpectedly succeeded: ' + second.status); process.exit(1); }
    console.log(data.token || data.ownerToken || '');
  })();
" "$login_code")"
TOKEN="$exchange_out"
[ -n "$TOKEN" ] || { echo "FAIL: login response had no token" >&2; exit 1; }

api() {
  local method="$1" path="$2" body="${3:-}"
  node -e "
    const [url, method, token, body] = process.argv.slice(1);
    const init = { method, headers: { 'x-tolongai-token': token } };
    if (body) { init.headers['content-type'] = 'application/json'; init.body = body; }
    fetch(url, init).then(async r => {
      const text = await r.text();
      if (!r.ok) { console.error(method + ' ' + url + ' -> ' + r.status + ' ' + text); process.exit(1); }
      console.log(text);
    });
  " "http://127.0.0.1:$PORT$path" "$method" "$TOKEN" "$body"
}

echo "6. Linking fake phone..."
since="$(api GET /api/phone | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.since || '');")"
api POST /api/phone/start "{\"since\":\"$since\"}" >/dev/null
sleep 1
compose exec -T bridge node -e "fetch('http://127.0.0.1:3011/_test/scan',{method:'POST'}).then(r=>process.exit(r.ok?0:1))"
phone_state="$(api GET /api/phone | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.state || '');")"
[ "$phone_state" = "connected" ] || { echo "FAIL: phone state is $phone_state" >&2; exit 1; }

echo "7. Choosing both groups and members over the API..."
node -e "
  const base = 'http://127.0.0.1:$PORT';
  const token = process.argv[1];
  const req = async (m, p, b) => {
    const r = await fetch(base + p, {
      method: m,
      headers: { 'x-tolongai-token': token, ...(b ? { 'content-type': 'application/json' } : {}) },
      ...(b ? { body: JSON.stringify(b) } : {})
    });
    const d = await r.json();
    if (!r.ok) throw new Error(m + ' ' + p + ' -> ' + r.status + ' ' + JSON.stringify(d));
    return d;
  };
  (async () => {
    const found = (await req('GET', '/api/gateway/found')).groups;
    const extG = found.find(g => g.name.includes('Buyer'));
    const intG = found.find(g => g.name.includes('Staff'));
    if (!extG || !intG) throw new Error('missing fake groups');

    const extR = await req('GET', '/api/gateway/roster?chat=external&group=' + extG.handle);
    const extMembers = extR.people.filter(p => !p.bot).map((p, i) => ({
      handle: p.handle,
      role: i === 0 ? 'buyer' : 'agent',
      names: [i === 0 ? 'Demo Buyer' : 'Demo Agent']
    }));
    await req('PUT', '/api/gateway/group', { chat: 'external', expectedRevision: extR.revision, group: extG.handle, members: extMembers });

    const intR = await req('GET', '/api/gateway/roster?chat=internal&group=' + intG.handle);
    const intMembers = intR.people.filter(p => !p.bot).map(p => ({
      handle: p.handle,
      role: 'agent',
      names: ['Demo Agent']
    }));
    await req('PUT', '/api/gateway/group', { chat: 'internal', expectedRevision: intR.revision, group: intG.handle, members: intMembers });

    const opts = await req('GET', '/api/external/options');
    await req('PUT', '/api/external/options', { key: 'replyLength', value: 'short', expectedRevision: opts.revision });
  })().catch(e => { console.error(e.message); process.exit(1); });
" "$TOKEN"

echo "8. Asking in each group and waiting for its answer..."
say() {
  compose exec -T bridge node -e "fetch('http://127.0.0.1:3011/_test/message',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chatId:process.argv[1],senderId:process.argv[2],text:process.argv[3]||'What papers are still needed for BK-9009?'})}).then(r=>process.exit(r.ok?0:1))" "$1" "$2" "${3:-}"
}
answered_in() {
  compose exec -T bridge node -e "fetch('http://127.0.0.1:3011/_test/state').then(r=>r.json()).then(d=>process.exit(d.sent.some(m=>m.chatId===process.argv[1]&&/Payslip/.test(m.text))?0:1))" "$1"
}
# A child that started before its stand-in tries Mortar again after 30 seconds.
if compose logs --no-color external internal 2>&1 | grep -q mcp_server_unavailable; then sleep 32; fi
# A message counts from the second after the last group was picked.
sleep 2
say 1234567890123456@g.us 1234567890@s.whatsapp.net
say 12345678901234567@g.us 12345678901@s.whatsapp.net
for group in 1234567890123456@g.us 12345678901234567@g.us; do
  replied=0
  for _ in $(seq 1 30); do
    if answered_in "$group"; then replied=1; break; fi
    sleep 1
  done
  [ "$replied" -eq 1 ] || { echo "FAIL: no answer in the ${group%%@*} group" >&2; compose logs --tail 30 gateway >&2; exit 1; }
done

# A posted answer can be Mortar's own fallback sentence, so the children must also have run cleanly.
if compose logs --no-color external internal 2>&1 | grep -q '"stage":"run"'; then
  echo "FAIL: a child could not answer by itself" >&2
  exit 1
fi

echo "8b. doctor finds nothing to fix, and a second setup changes no key and leaves the bridge alone..."
run_setup doctor
keys_before="$(cat "$TEST_HOME"/*.env | sha256sum)"
bridge_before="$(docker inspect --format '{{.Id}} {{.State.StartedAt}}' "$(compose ps -q bridge)")"
run_setup setup > "$TEST_HOME/setup.out"
[ "$keys_before" = "$(cat "$TEST_HOME"/*.env | sha256sum)" ] || { echo "FAIL: a second setup changed a key" >&2; exit 1; }
[ "$bridge_before" = "$(docker inspect --format '{{.Id}} {{.State.StartedAt}}' "$(compose ps -q bridge)")" ] || { echo "FAIL: a second setup recreated the bridge" >&2; exit 1; }

echo "8c. The mortar-agent command works from another folder..."
agent_command() { (cd / && env -u DISPLAY -u WAYLAND_DISPLAY "$TEST_HOME/bin/mortar-agent" "$@"); }
agent_command status | tee "$TEST_HOME/status.out"
grep -q '^WhatsApp  Connected since ' "$TEST_HOME/status.out" || { echo "FAIL: status does not say that the phone is connected" >&2; exit 1; }
grep -q '^Parts     5 of 5 healthy$' "$TEST_HOME/status.out" || { echo "FAIL: status does not count five healthy parts" >&2; exit 1; }
for word in open login; do
  if agent_command "$word" | grep -q '#code='; then echo "FAIL: $word printed a link into a pipe" >&2; exit 1; fi
done
# With no word it only helps. A setup here would answer for the owner and could restart the bridge.
for words in "" help; do
  agent_command $words | grep -q '^mortar-agent <command>$' || { echo "FAIL: '$words' did not print the help" >&2; exit 1; }
done
agent_command "" | grep -q '^mortar-agent <command>$' || { echo "FAIL: an empty word did not print the help" >&2; exit 1; }
if agent_command setup 2>/dev/null; then echo "FAIL: the command ran a setup" >&2; exit 1; fi
[ "$bridge_before" = "$(docker inspect --format '{{.Id}} {{.State.StartedAt}}' "$(compose ps -q bridge)")" ] || { echo "FAIL: the command recreated the bridge" >&2; exit 1; }
# A stand-in browser gets the link, and the terminal's input is left alone: reading it froze this command under sudo-rs.
mkdir -p "$TEST_HOME/browser"
printf '#!/bin/sh\nprintf "%%s" "$1" > "%s/opened"\n' "$TEST_HOME" > "$TEST_HOME/browser/xdg-open"
chmod 755 "$TEST_HOME/browser/xdg-open"
left="$(printf 'typed\n' | (cd / && env -u SSH_CONNECTION DISPLAY=:9 PATH="$TEST_HOME/browser:$PATH" "$TEST_HOME/bin/mortar-agent" open >/dev/null; cat))"
grep -q '#code=' "$TEST_HOME/opened" || { echo "FAIL: open gave the browser no link" >&2; exit 1; }
rm -f "$TEST_HOME/opened"
[ "$left" = typed ] || { echo "FAIL: open read the terminal's input" >&2; exit 1; }
agent_command hold >/dev/null
[ -e "$TEST_HOME/HOLD" ] && agent_command status | grep -q '^Updates   Held' || { echo "FAIL: hold did not hold updates" >&2; exit 1; }
agent_command resume >/dev/null
[ ! -e "$TEST_HOME/HOLD" ] || { echo "FAIL: resume left updates held" >&2; exit 1; }
# A made-up number goes in first, so the check has something to hide.
compose exec -T gateway sh -c 'echo "{\"probe\":\"60123456789\"}" > /proc/1/fd/1'
for _ in $(seq 1 10); do compose logs --no-color gateway | grep -q 60123456789 && break; sleep 1; done
compose logs --no-color gateway | grep -q 60123456789 || { echo "FAIL: the log has no number to hide, so this step proves nothing" >&2; exit 1; }
agent_command logs 200 > "$TEST_HOME/logs.out"
grep -q '"probe":"(number hidden)"' "$TEST_HOME/logs.out" || { echo "FAIL: logs did not show the line with its number hidden" >&2; exit 1; }
if grep -q '^bridge' "$TEST_HOME/logs.out"; then echo "FAIL: logs showed the bridge's log" >&2; exit 1; fi
if grep -Eq '[0-9]{7,}' "$TEST_HOME/logs.out"; then echo "FAIL: logs printed a long number" >&2; exit 1; fi
if agent_command nonsense 2>/dev/null; then echo "FAIL: an unknown command passed" >&2; exit 1; fi
compose stop external >/dev/null
if agent_command status > "$TEST_HOME/status.out"; then echo "FAIL: status passed with a stopped part" >&2; exit 1; fi
grep -q 'Not healthy: external' "$TEST_HOME/status.out" || { cat "$TEST_HOME/status.out" >&2; exit 1; }
compose up -d --no-deps --wait external >/dev/null

echo "9. Restarting all services and checking members and settings persist..."
compose restart bridge gateway external internal >/dev/null
compose restart stub-external stub-internal >/dev/null
for svc in bridge gateway external internal; do
  for _ in $(seq 1 30); do
    health="$(docker inspect --format '{{.State.Health.Status}}' "$(compose ps -q "$svc")")"
    if [ "$health" = "healthy" ]; then break; fi
    sleep 1
  done
  [ "$health" = "healthy" ] || { echo "FAIL: $svc unhealthy after restart" >&2; exit 1; }
done
node -e "
  const base = 'http://127.0.0.1:$PORT';
  const token = process.argv[1];
  const req = async (p) => {
    const r = await fetch(base + p, { headers: { 'x-tolongai-token': token } });
    if (!r.ok) throw new Error(p + ' -> ' + r.status);
    return r.json();
  };
  (async () => {
    const groups = (await req('/api/gateway/groups')).groups;
    const people = Object.fromEntries(groups.filter((g) => !g.needsGroup).map((g) => [g.scope, g.members.length]));
    if (people.external !== 2 || people.internal !== 1) throw new Error('groups or members lost: ' + JSON.stringify(people));
    const opts = await req('/api/external/options');
    const rl = opts.open.find(o => o.key === 'replyLength');
    if (!rl || rl.value !== 'short') throw new Error('replyLength not kept after restart');
  })().catch(e => { console.error(e.message); process.exit(1); });
" "$TOKEN"

echo "9b. Crashing the bridge: it comes back alone, and the gateway still hears the group..."
bridge="$(compose ps -q bridge)"
started="$(docker inspect --format '{{.State.StartedAt}}' "$bridge")"
compose exec -T bridge node -e "process.kill(1)" || true
say_again() { say 1234567890123456@g.us 1234567890@s.whatsapp.net 2>/dev/null; }
replied=0
for try in $(seq 1 40); do
  sleep 1
  [ "$(docker inspect --format '{{.State.StartedAt}}' "$bridge")" != "$started" ] || continue
  if answered_in 1234567890123456@g.us 2>/dev/null; then replied=1; break; fi
  if [ $((try % 5)) -eq 0 ]; then say_again || true; fi
done
[ "$replied" -eq 1 ] || { echo "FAIL: the gateway lost the restarted bridge" >&2; exit 1; }

echo "9c. Restarting the shared network alone: doctor says so, and setup repairs it..."
# Compose would restart the others with it, and a crash or Docker itself does not.
docker restart "$(compose ps -q net)" >/dev/null
sleep 3
if run_setup doctor > "$TEST_HOME/doctor.out"; then echo "FAIL: doctor missed the lost network" >&2; exit 1; fi
grep -q '^fix: The bridge or the gateway lost the shared network' "$TEST_HOME/doctor.out" || { cat "$TEST_HOME/doctor.out" >&2; exit 1; }
# The repair removes two containers, and their logs belong to the scan at the end.
compose logs --no-color bridge gateway > "$TEST_HOME/before-repair.log" 2>&1
run_setup setup > "$TEST_HOME/setup.out"
compose up -d --no-deps --force-recreate --wait stub-gateway >/dev/null
run_setup doctor

echo "9d. Clearing both memories between two walks..."
name_codes() {
  compose exec -T gateway node -e "const c=JSON.parse(require('fs').readFileSync('/config/state.json')).chats;console.log(Object.values(c).reduce((n,x)=>n+Object.keys(x.tokens).length,0))"
}
say 1234567890123456@g.us 1234567890@s.whatsapp.net "Demo Agent asked me what papers are still needed for BK-9009?"
for _ in $(seq 1 20); do [ "$(name_codes)" -eq 0 ] || break; sleep 1; done
[ "$(name_codes)" -gt 0 ] || { echo "FAIL: no name codes to clear, so this step proves nothing" >&2; exit 1; }
kept() { docker inspect --format '{{.Id}} {{.State.StartedAt}}' "$(compose ps -q bridge)"; compose exec -T gateway sha256sum /config/group.yml; }
kept_before="$(kept)"
[ "$(run_setup reset)" = "cleared: external, internal" ] || { echo "FAIL: reset did not clear both groups" >&2; exit 1; }
[ "$(name_codes)" = 0 ] || { echo "FAIL: reset left name codes" >&2; exit 1; }
[ "$kept_before" = "$(kept)" ] || { echo "FAIL: reset changed the members or the bridge" >&2; exit 1; }
# Stopped half way: the gateway comes back.
(run_setup reset >/dev/null 2>&1) & reset_pid=$!
for _ in $(seq 1 100); do [ -n "$(compose ps -q --status running gateway)" ] || break; sleep 0.1; done
pkill -INT -f "$AGENT_DIR/setup.sh reset" || { echo "FAIL: reset ended before it could be stopped" >&2; exit 1; }
wait "$reset_pid" || true
run_setup doctor >/dev/null || { echo "FAIL: not healthy after a reset" >&2; exit 1; }

echo "10. Writing a refusal and checking bridge makes no new attempt after restart..."
compose exec -T bridge node -e "fetch('http://127.0.0.1:3011/_test/refuse',{method:'POST'}).then(r=>process.exit(r.ok?0:1))"
sleep 1
compose restart bridge >/dev/null
for _ in $(seq 1 30); do
  health="$(docker inspect --format '{{.State.Health.Status}}' "$(compose ps -q bridge)")"
  if [ "$health" = "healthy" ]; then break; fi
  sleep 1
done
compose exec -T bridge node -e "
  fetch('http://127.0.0.1:3011/_test/state').then(r=>r.json()).then(d => {
    if (d.link.state !== 'refused') { console.error('expected refused, got ' + d.link.state); process.exit(1); }
    if (d.socketCalls !== 0) { console.error('expected 0 socket calls after restart, got ' + d.socketCalls); process.exit(1); }
  });
"

echo "10b. doctor says what a person must do about the refusal..."
if run_setup doctor > "$TEST_HOME/doctor.out"; then echo "FAIL: doctor saw nothing wrong" >&2; exit 1; fi
[ "$(grep -c '^fix:' "$TEST_HOME/doctor.out")" -eq 1 ] && grep -q '^fix: Phone is refused' "$TEST_HOME/doctor.out" || { cat "$TEST_HOME/doctor.out" >&2; exit 1; }

echo "11. Checking container logs for secrets, codes, numbers and group ids..."
logs="$(compose logs --no-color bridge gateway external internal 2>&1; cat "$TEST_HOME/setup.out" "$TEST_HOME/doctor.out" "$TEST_HOME/before-repair.log")"
secrets=(
  "$MODEL_KEY"
  "TEST-QR-VALUE-DO-NOT-LOG"
  "$login_code"
  "1234567890"
  "000000000@"
)
for file in "$TEST_HOME/gateway.env" "$TEST_HOME/external.env" "$TEST_HOME/internal.env"; do
  while IFS='=' read -r k v; do
    if [ -n "$v" ]; then secrets+=("$v"); fi
  done < "$file"
done
for secret in "${secrets[@]}"; do
  if printf '%s' "$logs" | grep -qF "$secret"; then
    echo "FAIL: a secret or id appeared in container logs" >&2
    exit 1
  fi
done

echo "PASS: empty-machine proof completed."
