#!/bin/bash
# Replay previously validated sculptures and exercise the no-key offline paths.
set -eu
export KALEB_ASAR="$PWD/release/win-unpacked/resources/app.asar"
dst=output/verification/photo
mkdir -p "$dst"
for id in ${*:-dino3 plane3 voyage2 trace dino3fit plane3base shipbase rounded shipround remixround}; do
  echo "$id starting"
  case "$id" in
    trace|rounded|shipround|remixround)
      node scripts/trace-check.mjs "$id" >"$dst/$id.log" 2>&1 ;;
    *)
      case "$id" in
        dino*) subject=dino;view=pair ;;
        plane*) subject=plane;view=pair ;;
        voyage*|ship*) subject=ship;view=front ;;
        *) exit 1 ;;
      esac
      node --import tsx scripts/photo-check.mts "tests/benchmarks/$id.json" "$subject" "$view" >"$dst/$id.log" 2>&1 ;;
  esac
  "../../3D Models/.venv/bin/python" scripts/evaluate-photo.py "$(head -1 "$dst/$id.log")" --slice >"$dst/$id-verification.log" 2>&1
  echo "$id verified"
done
