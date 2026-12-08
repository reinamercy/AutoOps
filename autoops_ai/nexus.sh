#!/usr/bin/env bash
set -euo pipefail
app_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
workspace="$(dirname "$app_dir")"
ui_port="${NEXUS_UI_PORT:-3001}"
api_port="${NEXUS_API_PORT:-8747}"
nexus_python="${NEXUS_PYTHON:-python3}"
next_cli="$app_dir/dashboard/node_modules/.bin/next"
if [[ ! -x "$next_cli" ]]; then
  printf 'Install dashboard dependencies once with npm --prefix "%s/dashboard" ci\n' "$app_dir" >&2
  exit 1
fi
export NEXUS_API_PORT="$api_port"
export NEXT_TELEMETRY_DISABLED=1
export PYTHONDONTWRITEBYTECODE=1
backend_args=(--port "$api_port" --ui-port "$ui_port")
if [[ -n "${NEXUS_MODEL_RUNNER:-}" ]]; then
  backend_args+=(--model-runner "$NEXUS_MODEL_RUNNER")
fi
if [[ -n "${NEXUS_JOURNAL:-}" ]]; then
  backend_args+=(--journal "$NEXUS_JOURNAL")
fi
cd "$workspace"
"$nexus_python" -m autoops_ai.nexus.server "${backend_args[@]}" &
nexus_api_pid=$!
nexus_ui_pid=
cleanup() {
  [[ -z "$nexus_ui_pid" ]] || kill "$nexus_ui_pid" 2>/dev/null || true
  kill "$nexus_api_pid" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM
cd "$app_dir/dashboard"
printf 'Open AutoOps Nexus at http://127.0.0.1:%s/nexus\n' "$ui_port"
"$next_cli" dev --webpack --hostname 127.0.0.1 --port "$ui_port" &
nexus_ui_pid=$!
while kill -0 "$nexus_api_pid" 2>/dev/null && kill -0 "$nexus_ui_pid" 2>/dev/null; do
  sleep 1
done
exit 1
