$ErrorActionPreference = 'Stop'
node "$PSScriptRoot/deploy-check.mjs"
exit $LASTEXITCODE
