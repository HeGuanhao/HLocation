[CmdletBinding()]
param([version]$Version='1.0.0', [string[]]$Libraries, [switch]$SkipMsi)
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    $deps = (New-Item -ItemType Directory -Path 'build\deps' -Force).FullName
    $stage = (New-Item -ItemType Directory -Path ("build\stage-" + [guid]::NewGuid().ToString('N').Substring(0,8))).FullName
    function Get-BuildAsset([string]$File, [string]$Url, [string]$Sha256) {
        $path = Join-Path $deps $File
        if (!(Test-Path -LiteralPath $path)) {
            curl.exe -fsSL --retry 3 $Url -o $path
            if ($LASTEXITCODE) { throw "Download failed: $Url" }
        }
        if ((Get-FileHash -LiteralPath $path).Hash -ne $Sha256) { throw "Unexpected SHA256: $path" }
    }
    Get-BuildAsset 'portable.zip' 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip' '4ACBED6DD1C744B0376E3B1CF57CE906F9DC9E95E68824584C8099A63025A3C3'
    Get-BuildAsset 'webview2.zip' 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.3351.48/microsoft.web.webview2.1.0.3351.48.nupkg' 'AD98E9D951361E62B6EDC137273EC1787242C5C28539C1A101F98A1E07D060F9'
    if (!$Libraries) {
        $lib = Join-Path $deps ('lib-' + (Get-FileHash requirements.txt).Hash.Substring(0,12))
        if (!(Test-Path -LiteralPath "$lib.ok")) {
            py -3.12 -m pip install --target $lib --no-deps --no-compile --require-hashes --only-binary=:all: -r requirements.txt
            if ($LASTEXITCODE) { throw 'Python packages failed to install' }
            New-Item -ItemType File -Path "$lib.ok" | Out-Null
        }
        $Libraries = @($lib)
    }
    py -3.12 installer\payload.py $stage @Libraries
    if ($LASTEXITCODE) { throw 'Payload generation failed' }
    & "$stage\runtime\python.exe" -B "$stage\device.py" --verify
    if ($LASTEXITCODE) { throw 'Embedded runtime check failed' }
    $csc = Join-Path $env:windir 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    $cscArgs = @('/nologo','/codepage:65001','/target:winexe','/platform:x64','/optimize+','/win32icon:winres\icon.ico','/win32manifest:native\app.manifest',
        "/out:$stage\HLocation.exe",'/r:System.Web.Extensions.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll',
        "/r:$stage\Microsoft.Web.WebView2.Core.dll","/r:$stage\Microsoft.Web.WebView2.WinForms.dll",'native\HLocation.cs')
    & $csc @cscArgs
    if ($LASTEXITCODE) { throw 'Desktop build failed' }
    $stage | Set-Content 'build\stage.txt' -Encoding utf8
    if (!$SkipMsi) {
        & .\installer\build.ps1 -Exe "$stage\HLocation.exe" -Version $Version -OutputDirectory 'output'
        $msi = Get-FileHash 'output\HLocation-x64.msi'
        ($msi.Hash.ToLowerInvariant() + '  HLocation-x64.msi') | Set-Content -Encoding ascii 'output\SHA256SUMS.txt'
        Get-Content 'output\SHA256SUMS.txt'
    }
} finally {
    Pop-Location
}
