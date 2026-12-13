# ARCHITECT: цепочка гейтов одной командой, независимой от харнесса: `$LASTEXITCODE` пробрасывается на каждом
# шаге, поэтому exit-код файла = GATE_EXIT. Запуск: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/gates.ps1
$ErrorActionPreference = 'Continue'

node scripts/i18n-dead-keys.mjs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$env:VITEST_MAX_WORKERS = '2'
$env:NODE_OPTIONS = '--max-old-space-size=8192 --max-semi-space-size=8'

npm run lint
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm run typecheck
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm test
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm run test:db
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm run check:bundle
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm run visual:stage
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npm run visual:stage
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

npx prettier --check --ignore-unknown (git diff --name-only --diff-filter=d HEAD)
exit $LASTEXITCODE
