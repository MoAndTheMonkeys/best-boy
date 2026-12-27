set -euo pipefail
test "$PGDATABASE" = bestboy_test
test "$PGUSER" = lab
test -n "$TEST_ADMIN_URL"
case "$PGHOST" in /tmp/best-boy-test.*) ;; *) exit 1 ;; esac
dump="$PGHOST/backup"
pg_dump -Fc -f "$dump"
createdb -U cluster_admin -O lab restored
pg_restore --exit-on-error -d restored "$dump"
for table in cards notes readers members audit; do
  query="select count(*),md5(string_agg(row_to_json(t)::text,',' order by row_to_json(t)::text)) from bestboy.$table t"
  test "$(psql -XAtc "$query")" = "$(psql -XAtd restored -c "$query")"
done
test "$(psql -XAtd restored -c 'select count(*) from bestboy.cards')" -gt 0
PGOPTIONS="-c bestboy.isolated_restore=restored" psql -Xq -d restored -v ON_ERROR_STOP=1 -f team/quarantine.sql
test "$(psql -XAtd restored -c 'select (select count(*) from auth_sessions)+(select count(*) from auth_devices)+(select count(*) from auth_flows)+(select count(*) from bestboy.links)+(select count(*) from bestboy.joins)+(select count(*) from bestboy.people where active)')" = 0
test "$(psql -XAtd restored -U bestboy_app -c "select has_table_privilege('bestboy.cards','select')")" = f
echo 'PASS isolated restore kept every card, note and reader, and let no old account, session, computer or link back in'
