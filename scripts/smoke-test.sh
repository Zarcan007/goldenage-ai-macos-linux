#!/usr/bin/env bash
# Paketlenmiş uygulamayı açar ve ana pencerenin gerçekten yüklendiğini doğrular.
set -uo pipefail
app="$1"
log=$(mktemp)
"$app" --no-sandbox --remote-debugging-port=9222 >"$log" 2>&1 &
pid=$!
ok=1
for _ in $(seq 60); do
  if curl -fsS http://127.0.0.1:9222/json/list 2>/dev/null | grep -q 'renderer/index.html'; then ok=0; break; fi
  grep -q 'Uncaught Exception' "$log" && break
  sleep 1
done
kill "$pid" 2>/dev/null
cat "$log"
if [[ $ok -ne 0 ]]; then echo "SMOKE TEST FAILED: main window did not open" >&2; else echo "SMOKE TEST PASSED"; fi
exit $ok
