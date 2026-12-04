#!/usr/bin/env bash
# Refreshes opencode/openapi.json from the running opencode service, then regenerates the client types in
# src/lib/opencode/schema.d.ts. With --offline, only regenerates the types from the committed snapshot.
# openapi-typescript still requires TypeScript 5, so it runs apart from the project's TypeScript 7.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "${1:-}" != "--offline" ]]; then
  tmp="$(mktemp)"
  opencode api GET /openapi.json > "$tmp"
  node -e '
    const fs = require("node:fs")
    const spec = JSON.parse(fs.readFileSync(process.argv[1], "utf8"))
    fs.writeFileSync("opencode/openapi.json", JSON.stringify(spec, null, 2) + "\n")
  ' "$tmp"
  rm -f "$tmp"
  opencode api GET /api/info | node -e '
    let s = ""
    process.stdin.on("data", (c) => (s += c)).on("end", () => {
      require("node:fs").writeFileSync("opencode/version.txt", JSON.parse(s).version + "\n")
    })
  '
fi

pnpm --package=openapi-typescript@7.13.0 --package=typescript@5 dlx \
  openapi-typescript opencode/openapi.json --output src/lib/opencode/schema.d.ts
echo "opencode $(cat opencode/version.txt): schema regenerated"
