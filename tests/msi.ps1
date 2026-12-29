param([string]$UpgradeFrom)
# Use only for a built copy of this project on a machine without HLocation.
$ErrorActionPreference='Stop'
$root = Split-Path -Parent $PSScriptRoot
$msi = (Get-Item -LiteralPath "$root\output\HLocation-x64.msi").FullName
$reg = 'HKCU:\Software\HeGuanhao\HLocation\Installer'
if (Test-Path -LiteralPath $reg) { throw 'HLocation is already installed. Skipping this isolated test.' }
if (Get-Process -Name HLocation -ErrorAction SilentlyContinue) { throw 'HLocation is running.' }
$dir = (New-Item -ItemType Directory -Path (Join-Path $root ('build\qa-' + [guid]::NewGuid().ToString('N').Substring(0,8)))).FullName
$target = Join-Path $dir 'HLocation'
function Invoke-TestMsi([string]$Mode,[string]$Extra,[string]$Name) {
    $arguments = "$Mode ""$msi"" /qn /norestart $Extra /l*v ""$dir\$Name.log"""
    $process = Start-Process -FilePath 'msiexec.exe' -WindowStyle Hidden -ArgumentList $arguments -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "$Name failed: $($process.ExitCode) $dir\$Name.log" }
    Write-Output "$Name passed"
}
$newPackage = $msi
if ($UpgradeFrom) { $msi = (Get-Item -LiteralPath $UpgradeFrom).FullName }
Invoke-TestMsi '/i' "INSTALLFOLDER=""$target"" HLDESKTOP=0 HLMENU=0 HLSTARTUP=0" 'install'
$installed = (Get-ItemProperty -LiteralPath $reg).InstallDir.TrimEnd('\')
if ($installed -ne $target) { throw "Unexpected installation path: $installed" }
try {
    if ($UpgradeFrom) {
        $oldPackage = $msi
        $msi = $newPackage
        try { Invoke-TestMsi '/i' '' 'upgrade' } catch { $msi = $oldPackage; throw }
        if ((Get-ItemProperty -LiteralPath $reg).InstallDir.TrimEnd('\') -ne $target) {throw 'Upgrade changed installation path'}
        if ((Get-FileHash "$target\web\app.js").Hash -ne (Get-FileHash "$root\web\app.js").Hash) {throw 'Upgrade did not replace the map UI'}
    }
    & "$target\runtime\python.exe" -B "$target\device.py" --verify
    if ($LASTEXITCODE -ne 0) { throw 'Runtime check failed' }
    foreach($file in @('web\leaflet\leaflet.js','web\index.html','HLocation.exe','WebView2Loader.dll','runtime\python312.zip')) {
        if (!(Test-Path -LiteralPath "$target\$file")) { throw "Missing $file" }
    }
    Invoke-TestMsi '/fa' '' 'repair'
} finally {
    if ((Get-ItemProperty -LiteralPath $reg).InstallDir.TrimEnd('\') -eq $target) {
        Invoke-TestMsi '/x' '' 'uninstall'
    }
}
if ((Test-Path -LiteralPath $reg) -or (Test-Path -LiteralPath $target)) { throw 'Uninstall left files or settings behind.' }
Write-Output 'No test installation left behind.'
