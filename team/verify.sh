set -euo pipefail
node --test --test-concurrency=1 team/*.test.ts
node e2e/team.mjs
bash team/restore-check.sh
bash team/package.sh
bash team/check-package.sh
