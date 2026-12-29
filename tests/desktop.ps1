$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    New-Item -ItemType Directory -Force -Path 'output\playwright' | Out-Null
    $stage = (Get-Content -LiteralPath 'build\stage.txt' -Raw).Trim()
    $csc = Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    $cscArgs = @('/nologo','/codepage:65001','/target:exe','/main:TestRunner','/platform:x64','/win32manifest:native\app.manifest',
        "/out:$stage\TestRunner.exe",'/r:System.Web.Extensions.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll',
        "/r:$stage\Microsoft.Web.WebView2.Core.dll","/r:$stage\Microsoft.Web.WebView2.WinForms.dll",'native\HLocation.cs','tests\DesktopTest.cs')
    & $csc @cscArgs
    if ($LASTEXITCODE) { throw 'Test build failed' }
    & "$stage\TestRunner.exe"
    if ($LASTEXITCODE) { throw 'Desktop smoke test failed' }
} finally {
    Pop-Location
}
