#!/system/bin/sh
set -eu
cd "$(dirname "$0")"

id=$(sed -n 's/^id=//p' apm/module.prop)
version=$(sed -n 's/^version=//p' apm/module.prop)
out="$PWD/${id}_${version}-apm.zip"

rm -f "$out"
(cd apm && zip -r -9 -X "$out" . >/dev/null)
echo "$out"
