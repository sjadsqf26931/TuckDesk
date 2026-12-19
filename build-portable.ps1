$ErrorActionPreference = "Stop"

# Always put rustup's .cargo\bin FIRST on PATH so MSVC toolchain shadows any standalone GNU rustc
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$env:Path = "$cargoBin;" + $env:Path

Write-Host "==> Checking toolchain..." -ForegroundColor Cyan
rustc --version
cargo --version
pnpm -v

Write-Host "==> Building standalone SideTray.exe (--no-bundle)..." -ForegroundColor Cyan
pnpm tauri build --no-bundle
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

$srcExe = "src-tauri\target\release\side-tray.exe"
$dstDir = "dist-portable"
New-Item -ItemType Directory -Force -Path $dstDir | Out-Null
if (-not (Test-Path "$dstDir\portable.flag")) {
    "" | Set-Content -Path "$dstDir\portable.flag" -Encoding ASCII
}

$running = Get-Process -Name "SideTray*" -ErrorAction SilentlyContinue
if ($running) {
    $stamp = Get-Date -Format "HHmmss"
    $dstExe = "$dstDir\SideTray-$stamp.exe"
    Copy-Item $srcExe $dstExe -Force
    Write-Host "==> SideTray is currently running; wrote updated binary to $dstExe" -ForegroundColor Yellow
} else {
    $dstExe = "$dstDir\SideTray.exe"
    Copy-Item $srcExe $dstExe -Force
    Write-Host "==> Build complete: $dstExe" -ForegroundColor Green
}

$sizeMb = [Math]::Round((Get-Item $dstExe).Length / 1MB, 2)
Write-Host "==> Output size: $sizeMb MB" -ForegroundColor Green
