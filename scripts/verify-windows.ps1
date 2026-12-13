param([switch]$SeparateAntivirus)
$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) { Write-Output 'SKIPPED Windows required'; exit 77 }
if (!(Get-Command uv -ErrorAction SilentlyContinue)) { Write-Output 'SKIPPED install uv'; exit 77 }
$failed = $false
$skipped = $false
$env:LEDGER_VERIFY_LIVE = '1'
$env:TRADE_LEDGER_PUBLIC = 'false'
$env:TRADE_LEDGER_SCANNER = 'off'
$env:TRADE_LEDGER_DATA_DIR = Join-Path ([IO.Path]::GetTempPath()) ("ledger-verify-" + [guid]::NewGuid())
$checks = [ordered]@{
    'Live API and private ACL' = 'test_malicious_corpus.py -k test_readiness_acl'
    'Upload rejections' = 'test_malicious_corpus.py -k not(eicar)'
    'Worker limits and isolation' = 'test_worker_limits.py -k not(network_blocked_below_python)'
}
Push-Location "$PSScriptRoot/../api"
try {
    # Exercise the same ASGI entry point as the browser and Lighthouse before the corpus.
    & uv run --frozen python -c "from trade_ledger.main import app; assert app.state.settings.public is False"
    if ($LASTEXITCODE -ne 0) { Write-Output "FAIL API startup"; $failed = $true }
    else { Write-Output "PASS API startup" }
    foreach ($name in $checks.Keys) {
        $params = ("tests/security/" + $checks[$name]).Split(' ')
        & uv run --frozen pytest -q @params
        if ($LASTEXITCODE -ne 0) { Write-Output "FAIL $name"; $failed = $true }
        else { Write-Output "PASS $name" }
    }
    if (!$SeparateAntivirus) {
        Write-Warning 'EICAR is a harmless test signature. Microsoft Defender may display an alert.'
        & uv run --frozen python ../scripts/check-av.py
        if ($LASTEXITCODE -eq 77) { $skipped = $true }
        elseif ($LASTEXITCODE -ne 0) { $failed = $true }
    }
} finally { Pop-Location }
if ($failed) { exit 1 }
if ($skipped) { exit 77 }
exit 0
