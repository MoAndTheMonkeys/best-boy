set -euo pipefail
test "$PGDATABASE" = bestboy_test
case "$PGHOST" in /tmp/best-boy-test.*) ;; *) exit 1 ;; esac
(cd dist && shasum -a 256 -c best-boy-team.sha256)
root="$PGHOST/release"
mkdir "$root"
tar xzf dist/best-boy-team.tar.gz -C "$root"
cd "$root"
test ! -e team/fixture.ts
test -z "$(find team -name '*.test.ts')"
test -z "$(grep -lE '__TAURI|desk_view|append_event|open_email' team/web/dist/assets/*.js)"
npm ci --ignore-scripts --omit=dev --no-audit --no-fund
export OWNER_ID=fixture OWNER_NAME=Fixture
MIGRATION_DATABASE_URL="$TEST_ADMIN_URL" node team/migrate.ts bootstrap
export DATABASE_URL="$TEST_DATABASE_URL"
unset TEST_ADMIN_URL TEST_DATABASE_URL OWNER_ID OWNER_NAME
export NODE_ENV=production PUBLIC_ORIGIN=https://team.example.invalid HOST=127.0.0.1
export OIDC_ISSUER=https://accounts.example.invalid OIDC_CLIENT_ID=synthetic OIDC_CLIENT_SECRET=synthetic
PORT=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
export PORT
node team/server.ts &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true' EXIT
url="http://127.0.0.1:$PORT"
host="Host: team.example.invalid"
curl --noproxy '*' -fsS --retry 5 --retry-connrefused --retry-delay 1 -H "$host" "$url/healthz" | grep '"ok":true'
curl --noproxy '*' -fsS -H "$host" "$url/" | grep 'Best Boy'
test "$(curl --noproxy '*' -s -H "$host" -o /dev/null -w '%{http_code}' "$url/api/me")" = 401
test "$(curl --noproxy '*' -s -H "$host" -H "Origin: $PUBLIC_ORIGIN" -H "Content-Type: application/json" -d '{}' -o /dev/null -w '%{http_code}' "$url/api/fixture")" = 401
test "$(curl --noproxy '*' -s -H "$host" -H "Content-Type: application/json" -d '{"code":"WRONG"}' -o /dev/null -w '%{http_code}' "$url/api/device")" = 403
echo 'PASS extracted production archive, restricted runtime, no desktop code, sign-in required and no test login'
