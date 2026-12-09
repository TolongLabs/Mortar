#!/usr/bin/env bash
# Replays scanned uploads against a running Mortar server, as the Manager demo profile (#205).
# usage: image-smoke.sh <base url>. Fails when an upload does not answer 201 or the server stops answering.
set -u
base=${1:?base url}
fixtures=$(dirname "$0")/../server/src/documents/__tests__
jar=$(mktemp)
curl --fail --silent --show-error --max-time 30 --cookie-jar "$jar" --output /dev/null \
  --header 'content-type: application/json' --data '{"profileId":"manager"}' "$base/api/session" || exit 1
failed=0
for file in ocr-sample.png ocr-sample.pdf ocr-12pages.pdf; do
  type=application/pdf
  [ "${file##*.}" = png ] && type=image/png
  code=$(curl --silent --max-time 300 --cookie "$jar" --output /dev/null --write-out '%{http_code} in %{time_total}s' \
    --form "file=@$fixtures/$file;type=$type" "$base/api/documents")
  echo "$file: $code"
  [ "${code%% *}" = 201 ] || failed=1
  curl --fail --silent --max-time 10 --output /dev/null "$base/api/health" || { echo "server stopped answering after $file"; failed=1; break; }
done
exit $failed
