#!/usr/bin/env bash
#
# One command that proves the phase 1-3 wiring on a throwaway local chain:
#
#   chain   : real registrar deployed, real signature, real mint
#   api     : availability, request creation, claim
#   mcp     : an AI client connects over streamable HTTP and calls the tools
#   web     : the real pages render against the same API
#
# Requires: foundry (anvil, forge, cast), node, python3, pnpm.
#
#   ./scripts/verify-local.sh [label]
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANVIL_PORT="${TAPEID_ANVIL_PORT:-8545}"
API_PORT="${TAPEID_API_PORT:-3101}"
MCP_PORT="${TAPEID_MCP_PORT:-3102}"
WEB_PORT="${TAPEID_WEB_PORT:-3103}"
GATEWAY_PORT="${TAPEID_GATEWAY_PORT:-3104}"
RPC="http://127.0.0.1:${ANVIL_PORT}"
DEV_ADDRESS="0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
DEV_KEY="0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
SELLER_KEY="0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
BUYER_KEY="0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"
LABEL="${1:-aguang}"
# The local registry is deployed for the root this project actually uses, so a
# rename cannot leave the two halves of this check pointing at different nodes.
ROOT_LABEL="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["rootName"].split(".")[0])' "$ROOT_DIR/config/brand.json")"
# The claim in step 1 mints LABEL, so the MCP smoke in step 3 asks for a
# different one — otherwise it would be testing the "already taken" path.
SMOKE_LABEL="${LABEL}x"
PACKAGE_LABEL="pkg${LABEL}"
ROOT_NAME="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["rootName"])' "$ROOT_DIR/config/brand.json")"
BASE_NODE="$(cd "$ROOT_DIR" && node -e 'import("viem").then(v => console.log(v.namehash(process.argv[1])))' "$ROOT_NAME")"

ANVIL_PID=""
API_PID=""
MCP_PID=""
WEB_PID=""
GATEWAY_PID=""

cleanup() {
  for pid in "$GATEWAY_PID" "$WEB_PID" "$MCP_PID" "$API_PID" "$ANVIL_PID"; do
    if [[ -n "$pid" ]]; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
}
trap cleanup EXIT

echo "==> building workspaces"
(cd "$ROOT_DIR" && pnpm build >/dev/null)

echo "==> starting anvil on port ${ANVIL_PORT}"
anvil --port "$ANVIL_PORT" --silent >"$ROOT_DIR/.anvil.log" 2>&1 &
ANVIL_PID=$!

for _ in $(seq 1 40); do
  if cast chain-id --rpc-url "$RPC" >/dev/null 2>&1; then break; fi
  sleep 0.25
done
cast chain-id --rpc-url "$RPC" >/dev/null

echo "==> deploying the local stack"
(
  cd "$ROOT_DIR/contracts"
  TAPEID_LOCAL_ROOT_LABEL="$ROOT_LABEL" \
  TAPEID_LOCAL_BASE_NODE="$BASE_NODE" \
  TAPEID_LOCAL_KEY="$DEV_KEY" \
    forge script script/DeployLocalStack.s.sol --rpc-url "$RPC" --broadcast 2>&1 \
    | grep -vE "WARN|^$" >/dev/null
)

BROADCAST="$ROOT_DIR/contracts/broadcast/DeployLocalStack.s.sol/31337/run-latest.json"
read -r REGISTRY REGISTRAR PROCESSOR CHECKOUT MARKET PAYMENT_TOKEN TRANSISTORS < <(python3 - "$BROADCAST" <<'PY'
import json
import sys

data = json.load(open(sys.argv[1]))
addresses = {}
for tx in data["transactions"]:
    name = tx.get("contractName")
    if name:
        addresses.setdefault(name, tx["contractAddress"])
print(
    addresses["LocalL2Registry"],
    addresses["TapeIDRegistrar"],
    addresses["MockProcessor"],
    addresses["TapeIDPackageCheckout"],
    addresses["TapeIDPackageMarket"],
    addresses["MockUSDT"],
    addresses["MockTransistors"],
)
PY
)

echo "    registry  ${REGISTRY}"
echo "    registrar ${REGISTRAR}"
echo "    processor ${PROCESSOR}"
echo "    checkout  ${CHECKOUT}"
echo "    market    ${MARKET}"
echo "    payment   ${PAYMENT_TOKEN}"

echo "==> [1/3] chain: sign off chain, mint on chain"
node "$ROOT_DIR/scripts/claim-e2e.mjs" \
  --rpc "$RPC" \
  --registry "$REGISTRY" \
  --registrar "$REGISTRAR" \
  --label "$LABEL" \
  | sed 's/^/    /'

echo "==> [2/3] api: availability and registration requests"
(
  cd "$ROOT_DIR/apps/api"
  TAPEID_L2_CHAIN_ID=31337 \
  TAPEID_RPC_URL="$RPC" \
  TAPEID_L2_REGISTRY="$REGISTRY" \
  TAPEID_REGISTRAR="$REGISTRAR" \
  TAPEID_PACKAGE_CHECKOUT="$CHECKOUT" \
  TAPEID_PACKAGE_MARKET="$MARKET" \
  TAPEID_PURCHASE_ENABLED=true \
  TAPEID_PURCHASE_MODE=native \
  TAPEID_PURCHASE_CURRENCY=ETH \
  TAPEID_PURCHASE_NATIVE_PRICE=0.001 \
  TAPEID_PURCHASE_TOKEN="$PAYMENT_TOKEN" \
  TAPEID_PURCHASE_TREASURY="$DEV_ADDRESS" \
  TAPEID_PURCHASE_TOKEN_DECIMALS=18 \
  TAPEID_TAPEOUT_CHAIN_ID=31337 \
  TAPEID_RULES_PROCESSOR="$PROCESSOR" \
  TAPEID_RULES_TRANSISTORS="$TRANSISTORS" \
  TAPEID_PACKAGE_QUOTE_KEY="$DEV_KEY" \
  TAPEID_ISSUER_KEY="$DEV_KEY" \
  PORT="$API_PORT" \
    node dist/index.js >"$ROOT_DIR/.api.log" 2>&1 &
  echo $! >"$ROOT_DIR/.api.pid"
)
API_PID="$(cat "$ROOT_DIR/.api.pid")"

echo "==> [3/3] mcp: an AI client over streamable HTTP"
(
  cd "$ROOT_DIR/apps/mcp"
  MCP_PORT="$MCP_PORT" \
  TAPEID_API_URL="http://127.0.0.1:${API_PORT}" \
    node dist/index.js >"$ROOT_DIR/.mcp.log" 2>&1 &
  echo $! >"$ROOT_DIR/.mcp.pid"
)
MCP_PID="$(cat "$ROOT_DIR/.mcp.pid")"

echo "==> [4/4] web: the real pages against the same API"
(
  cd "$ROOT_DIR/apps/web"
  TAPEID_API_URL="http://127.0.0.1:${API_PORT}" \
    node node_modules/next/dist/bin/next start -p "$WEB_PORT" >"$ROOT_DIR/.web.log" 2>&1 &
  echo $! >"$ROOT_DIR/.web.pid"
)
WEB_PID="$(cat "$ROOT_DIR/.web.pid")"

echo "==> [5/5] gateway: CCIP-Read resolution against the local registry"
(
  cd "$ROOT_DIR/apps/gateway"
  TAPEID_GATEWAY_SIGNER_KEY="$DEV_KEY" \
  TAPEID_GATEWAY_ALLOWED_SENDERS="$REGISTRAR" \
  TAPEID_LOCAL_RPC_URL="$RPC" \
  GATEWAY_PORT="$GATEWAY_PORT" \
    node dist/index.js >"$ROOT_DIR/.gateway.log" 2>&1 &
  echo $! >"$ROOT_DIR/.gateway.pid"
)
GATEWAY_PID="$(cat "$ROOT_DIR/.gateway.pid")"

for _ in $(seq 1 60); do
  api_ok=0
  mcp_ok=0
  web_ok=0
  gateway_ok=0
  curl -sf "http://127.0.0.1:${API_PORT}/healthz" >/dev/null 2>&1 && api_ok=1
  curl -sf "http://127.0.0.1:${MCP_PORT}/healthz" >/dev/null 2>&1 && mcp_ok=1
  curl -sf "http://127.0.0.1:${WEB_PORT}/" >/dev/null 2>&1 && web_ok=1
  curl -sf "http://127.0.0.1:${GATEWAY_PORT}/healthz" >/dev/null 2>&1 && gateway_ok=1
  if [[ "$api_ok" == "1" && "$mcp_ok" == "1" && "$web_ok" == "1" && "$gateway_ok" == "1" ]]; then break; fi
  if ! kill -0 "$API_PID" 2>/dev/null; then echo "api died:"; tail -20 "$ROOT_DIR/.api.log"; exit 1; fi
  if ! kill -0 "$MCP_PID" 2>/dev/null; then echo "mcp died:"; tail -20 "$ROOT_DIR/.mcp.log"; exit 1; fi
  if ! kill -0 "$WEB_PID" 2>/dev/null; then echo "web died:"; tail -20 "$ROOT_DIR/.web.log"; exit 1; fi
  if ! kill -0 "$GATEWAY_PID" 2>/dev/null; then echo "gateway died:"; tail -20 "$ROOT_DIR/.gateway.log"; exit 1; fi
  sleep 0.25
done

curl -sf "http://127.0.0.1:${API_PORT}/healthz" >/dev/null || { echo "api never became healthy"; tail -20 "$ROOT_DIR/.api.log"; exit 1; }
curl -sf "http://127.0.0.1:${MCP_PORT}/healthz" >/dev/null || { echo "mcp never became healthy"; tail -20 "$ROOT_DIR/.mcp.log"; exit 1; }
curl -sf "http://127.0.0.1:${WEB_PORT}/" >/dev/null || { echo "web never became healthy"; tail -20 "$ROOT_DIR/.web.log"; exit 1; }
curl -sf "http://127.0.0.1:${GATEWAY_PORT}/healthz" >/dev/null || { echo "gateway never became healthy"; tail -20 "$ROOT_DIR/.gateway.log"; exit 1; }

echo "==> package E2E: atomic mint, signed card, circuit decision, atomic resale"
node "$ROOT_DIR/scripts/package-e2e.mjs" \
  --rpc "$RPC" \
  --api "http://127.0.0.1:${API_PORT}" \
  --registry "$REGISTRY" \
  --registrar "$REGISTRAR" \
  --checkout "$CHECKOUT" \
  --market "$MARKET" \
  --token "$PAYMENT_TOKEN" \
  --processor "$PROCESSOR" \
  --label "$PACKAGE_LABEL" \
  --seller-key "$SELLER_KEY" \
  --buyer-key "$BUYER_KEY" \
  --admin-key "$DEV_KEY" \
  | sed 's/^/    /'

echo "    gateway:"
node "$ROOT_DIR/apps/gateway/scripts/smoke.mjs" \
  --url "http://127.0.0.1:${GATEWAY_PORT}" \
  --resolver "$REGISTRAR" \
  --registry "$REGISTRY" \
  --chain-id 31337 \
  --label "$LABEL" \
  --expect 0x70997970C51812dc3A010C7d01b50e0d17dc79C8 \
  | sed 's/^/      /'

echo "    web pages:"
python3 - "$WEB_PORT" "$SMOKE_LABEL" <<'PY'
import sys
import urllib.request

port, label = sys.argv[1], sys.argv[2]


def get(path):
    with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=20) as response:
        return response.status, response.read().decode("utf-8")


# The site is English only: check-web-english.mjs fails the build if a CJK
# character reaches apps/web, so these assertions look for the English copy.
checks = []

# Structural, not copy: the hero used to be asserted by its headline, so
# rewriting the headline failed this smoke test while the page was fine.
status, html = get("/")
checks.append(("homepage renders", status == 200 and 'class="hero"' in html))
checks.append(("hero search box present", 'id="name-search"' in html))
checks.append(("brand renders from config", "TapeID" in html))
checks.append(("unaffiliated disclaimer present", "not affiliated" in html and "Binance" in html))

status, html = get("/claim?label=" + label)
checks.append(("claim page renders", status == 200 and "Claim a name" in html))

status, html = get("/name/" + label)
checks.append(("name page handles an unregistered name", status == 200 and "has not been registered" in html))

status, html = get("/docs/reference/mcp")
checks.append(("developer page lists the MCP tools", status == 200 and "check_name" in html))

status, html = get("/packages")
checks.append(("identity-package builder renders", status == 200 and "Build an identity package" in html))

status, html = get("/market")
checks.append(("whole-package market renders", status == 200 and "Identity package market" in html))

failed = False
for name, ok in checks:
    print(f"      {'PASS' if ok else 'FAIL'}  {name}")
    if not ok:
        failed = True
sys.exit(1 if failed else 0)
PY

echo "    api /v1/config:"
curl -sf "http://127.0.0.1:${API_PORT}/v1/config" \
  | python3 -c "
import json, sys
data = json.load(sys.stdin)['data']
print('      product   ', data['productName'])
print('      rootName  ', data['rootName'])
print('      registrar ', data['registrar'])
print('      features  ', data['features'])
"

curl -sf "http://127.0.0.1:${API_PORT}/v1/package-templates" \
  | python3 -c "
import json, sys
templates = json.load(sys.stdin)['data']['templates']
print('      package circuits', len(templates))
print('      payment circuit  ', any(item['template'] == 'agent-spend' for item in templates))
"

TAPEID_SMOKE_NAME="$SMOKE_LABEL" \
  node "$ROOT_DIR/apps/mcp/scripts/smoke.mjs" "http://127.0.0.1:${MCP_PORT}/mcp" \
  | sed 's/^/    /'

echo "==> phase 1-3 local wiring verified"
