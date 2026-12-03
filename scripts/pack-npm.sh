#!/usr/bin/env bash
# Builds the npm package (npx @trustabl/agent-dashboard) into dist/npm and packs it:
# the prebuilt standalone server, the launcher and the pinned-CLI installer.
# Nothing compiles on the user's machine.
#   scripts/pack-npm.sh [version]     version defaults to package.json's
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
VERSION="${1:-$(node -p 'require("./package.json").version')}"
OUT=dist/npm

rm -rf "$OUT" && mkdir -p "$OUT/scripts"
NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1 npx next build
cp -r .next/standalone "$OUT/app"
cp -r .next/static "$OUT/app/.next/static"
cp -r npm/bin "$OUT/bin"
cp -r scripts/fetch-tools.mjs scripts/lib "$OUT/scripts/"
cp tools.lock.json LICENSE README.md "$OUT/"

VERSION="$VERSION" node -e '
const src = require("./package.json")
const pkg = {
  name: "@trustabl/agent-dashboard",
  version: process.env.VERSION,
  description: src.description,
  license: src.license,
  repository: { type: "git", url: "git+https://github.com/trustabl/agent-dashboard.git" },
  homepage: "https://github.com/trustabl/agent-dashboard#readme",
  engines: src.engines,
  bin: { "agent-dashboard": "bin/agent-dashboard.mjs" },
  files: ["app", "bin", "scripts", "tools.lock.json"],
}
require("fs").writeFileSync(process.argv[1], JSON.stringify(pkg, null, 2) + "\n")
' "$OUT/package.json"

(cd "$OUT" && npm pack --silent)
