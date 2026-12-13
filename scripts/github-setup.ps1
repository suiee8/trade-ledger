$ErrorActionPreference = 'Stop'
node "$PSScriptRoot/github-setup.mjs"
exit $LASTEXITCODE
