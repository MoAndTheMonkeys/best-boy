set -euo pipefail
NODE_ENV=production npm run team:build
mkdir -p dist
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
mkdir -p "$out/team/web" "$out/docs"
cp package.json package-lock.json "$out/"
cp team/{auth.ts,auth.sql,domain.ts,quarantine.sql,schema.sql,migrate.ts,server.ts} "$out/team/"
(
  cd "$out"
  node --input-type=module <<'JS'
import {readFileSync,writeFileSync} from "node:fs";
const pkg = JSON.parse(readFileSync("package.json","utf8"));
const {postgres,"openid-client":oidc}=pkg.dependencies;
writeFileSync("package.json",JSON.stringify({
  name:"best-boy-team",version:pkg.version,private:true,license:pkg.license,type:"module",
  scripts:{"team:start":pkg.scripts["team:start"]},
  dependencies:{postgres,"openid-client":oidc}
},null,2));
JS
  npm install --package-lock-only --ignore-scripts --offline --no-audit --no-fund
)
cp -R team/web/dist "$out/team/web/"
cp docs/TEAM.md "$out/docs/"
cp team/contract.md "$out/team/"
cp LICENSE "$out/"
COPYFILE_DISABLE=1 tar -C "$out" -czf dist/best-boy-team.tar.gz team docs LICENSE package.json package-lock.json
(cd dist && shasum -a 256 best-boy-team.tar.gz >best-boy-team.sha256)
