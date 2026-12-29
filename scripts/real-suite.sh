#!/bin/bash
# Replay recorded responses on the development Mac, then check locked STL files.
set -euo pipefail
py="../../3D Models/.venv/bin/python"
out=output/verification
mkdir -p "$out"
log="$out/real-replay.log"
node --import tsx scripts/real-benchmark.mts >"$log" 2>&1 || { tail -c 700 "$log"; exit 1; }
folder="$(head -1 "$log")"
cat "$log"
for id in lamp chair swivel; do
 for stage in original final; do
  printf '%s %s\n' "$id" "$stage"
  "$py" scripts/assess-real.py "$folder/$id/$stage" "$(dirname "$folder")/Benchmarks/SetA/$id.json" --slice
 done
done
"$py" scripts/real-gallery.py "$folder" "$out/real-photos.html"
"$py" scripts/real-archive.py "$folder"
