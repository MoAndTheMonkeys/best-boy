set -euo pipefail
umask 077
unset PGSERVICE PGHOSTADDR PGOPTIONS DATABASE_URL OIDC_ISSUER OIDC_CLIENT_ID OIDC_CLIENT_SECRET
export PATH="$(pg_config --bindir):$PATH"
base=$(mktemp -d /tmp/best-boy-test.XXXXXXXX)
cleanup() {
  if test -s "$base/pg/postmaster.pid"; then
    pg_ctl -D "$base/pg" -m fast -w stop >/dev/null || return
  fi
  rm -rf "$base"
}
trap cleanup EXIT
export PGUSER=cluster_admin PGDATABASE=postgres PGHOST="$base"
PGPORT=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
export PGPORT
admin=$(openssl rand -hex 24)
app=$(openssl rand -hex 24)
printf '%s\n' "$admin" >"$base/pw"
initdb -D "$base/pg" --auth-local=trust --auth-host=scram-sha-256 --pwfile="$base/pw" -U cluster_admin --no-locale -E UTF8 >/dev/null
pg_ctl -D "$base/pg" -l "$base/log" -o "-c listen_addresses=127.0.0.1 -k $base -p $PGPORT" -w start >/dev/null
psql -Xq -v ON_ERROR_STOP=1 <<SQL
CREATE ROLE lab LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '$admin';
SQL
createdb bestboy_test
export PGDATABASE=bestboy_test
psql -Xq -v ON_ERROR_STOP=1 <<SQL
CREATE ROLE bestboy_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '$app';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CREATE ON DATABASE bestboy_test TO lab;
GRANT CREATE ON SCHEMA public TO lab;
SQL
export PGUSER=lab
export TEST_DATABASE_URL="postgres://bestboy_app:$app@127.0.0.1:$PGPORT/bestboy_test"
export TEST_ADMIN_URL="postgres://lab:$admin@127.0.0.1:$PGPORT/bestboy_test"
export NODE_ENV=test
MIGRATION_DATABASE_URL="$TEST_ADMIN_URL" node team/migrate.ts
"$@"
