[CmdletBinding()]
param(
  [switch] $Offline,
  [switch] $InstallDependencies
)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$old = Get-Location
function Confirm-GlossCaseStep([string]$Name) {
  if ($LASTEXITCODE -ne 0) { throw "$Name failed with exit $LASTEXITCODE" }
}
try {
  Set-Location -LiteralPath $root
  $cargoBin = Join-Path $HOME '.cargo\bin'
  if (!(Get-Command cargo.exe -ErrorAction SilentlyContinue) -and (Test-Path -LiteralPath (Join-Path $cargoBin 'cargo.exe'))) {
    $env:PATH = "$cargoBin;$env:PATH"
  }
  if (!(Get-Command cargo.exe -ErrorAction SilentlyContinue)) { throw 'Install Rust and a native Windows toolchain first.' }
  $hostLine = rustc -Vv | Select-String '^host: '
  if ($hostLine -notmatch 'x86_64-pc-windows-') { throw 'This portable package requires a Windows x64 Rust toolchain.' }
  if (!$env:CARGO_BUILD_JOBS) { $env:CARGO_BUILD_JOBS = '2' }
  if ($InstallDependencies -or !(Test-Path -LiteralPath 'node_modules\.bin\vite.cmd')) {
    $npmArgs = @('ci','--no-audit','--no-fund')
    if ($Offline) { $npmArgs += '--offline' }
    & npm.cmd @npmArgs
    Confirm-GlossCaseStep 'npm ci'
  }
  & npm.cmd run build
  Confirm-GlossCaseStep 'Web assets'
  $argsBuild = @('build','--workspace','--release','--locked','--features','custom-protocol')
  if ($Offline) { $argsBuild += '--offline' }
  & cargo.exe @argsBuild
  Confirm-GlossCaseStep 'Native build'
  $version = (Get-Content -LiteralPath package.json -Encoding UTF8 -Raw | ConvertFrom-Json).version
  $release = if ($env:CARGO_TARGET_DIR) { Join-Path $env:CARGO_TARGET_DIR 'release' } else { Join-Path $root 'target\release' }
  $output = Join-Path $root 'out'
  $app = Join-Path $output "GlossCase-$version"
  $stage = Join-Path $root ('.build\package-' + [guid]::NewGuid().ToString('N') + '\GlossCase')
  $null = [IO.Directory]::CreateDirectory($stage)
  $null = [IO.Directory]::CreateDirectory($app)
  Copy-Item -LiteralPath (Join-Path $release 'glosscase.exe') -Destination (Join-Path $stage 'GlossCase.exe')
  Copy-Item -LiteralPath (Join-Path $release 'glosscase-cli.exe') -Destination $stage
  Copy-Item -LiteralPath (Join-Path $release 'glosscase-x.exe') -Destination $stage
  $loader = Join-Path $release 'WebView2Loader.dll'
  if (Test-Path -LiteralPath $loader) { Copy-Item -LiteralPath $loader -Destination $stage }
  elseif ($hostLine -match 'windows-gnu') { throw 'Missing WebView2Loader.dll in the GNU release build.' }
  Copy-Item -LiteralPath 'docs\quickstart.md' -Destination (Join-Path $stage 'README.md')
  Get-ChildItem -LiteralPath $stage -File | ForEach-Object {
    Copy-Item -LiteralPath $_.FullName -Destination $app -Force
  }
  $zip = Join-Path $output "GlossCase-$version-windows-x64.zip"
  Compress-Archive -LiteralPath $stage -DestinationPath $zip -Force -CompressionLevel Optimal
  Get-Item -LiteralPath (Join-Path $app 'GlossCase.exe'), $zip | Select-Object FullName, Length
  Write-Host ("SHA256 " + (Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash)
} finally {
  Set-Location -LiteralPath $old.Path
}
