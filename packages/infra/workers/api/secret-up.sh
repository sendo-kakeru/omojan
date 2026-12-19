#!/usr/bin/env bash
set -Eeuo pipefail
IFS=$'\n\t'

# --- ENV 必須 & バリデーション ---
: "${ENV:?ENV is required (production|staging)}"
case "$ENV" in
  production|staging) ;;
  *) echo "ENV must be one of: production | staging" >&2; exit 2 ;;
esac

# --- スクリプトの場所を基準に絶対パス解決 ---
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd)"
# INFRA_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"        # => packages/infra
API_DIR="$(cd "$SCRIPT_DIR/../../../api" && pwd)"   # => packages/api

case "$ENV" in
  production)   VARS_FILE="$SCRIPT_DIR/.env.production" ;;
  staging)      VARS_FILE="$SCRIPT_DIR/.env.staging"  ;;
esac

cd "$API_DIR"
# cf の一括更新は JSON しか受け取らないので、.env 形式から変換して渡す。値がプロセス一覧やディスクに残らないよう標準入力で渡す
node --input-type=module -e '
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const secrets = Object.fromEntries(
  Object.entries(parseEnv(readFileSync(process.argv[1], "utf8"))).map(
    ([name, text]) => [name, { name, text, type: "secret_text" }],
  ),
);
process.stdout.write(JSON.stringify({ secrets }));
' "$VARS_FILE" | pnpm exec cf workers secrets bulk-edit --worker "api-$ENV" --file /dev/stdin
