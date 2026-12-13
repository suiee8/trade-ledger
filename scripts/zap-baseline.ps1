$ErrorActionPreference = 'Stop'
node "$PSScriptRoot/deploy-check.mjs" --zap
exit $LASTEXITCODE
