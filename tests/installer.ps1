# Inspect the compiled MSI without installing it or consulting the user's settings.
$ErrorActionPreference = 'Stop'
$msi = (Get-Item -LiteralPath "$PSScriptRoot\..\output\HLocation-x64.msi").FullName
$installer = New-Object -ComObject WindowsInstaller.Installer
$db = $installer.OpenDatabase($msi, 0)
function Get-InstallerRow([string]$Sql) {
    $view = $db.OpenView($Sql)
    try {
        [void]$view.Execute()
        $row = $view.Fetch()
        if (!$row -or $view.Fetch()) { throw "Expected exactly one row for $Sql" }
        return ,$row
    } finally { [void]$view.Close() }
}

$label = Get-InstallerRow "SELECT Y,Height FROM Control WHERE Dialog_='HLProgress' AND Control='StatusLabel'"
$action = Get-InstallerRow "SELECT Y,Height FROM Control WHERE Dialog_='HLProgress' AND Control='ActionText'"
$bar = Get-InstallerRow "SELECT Y FROM Control WHERE Dialog_='HLProgress' AND Control='ProgressBar'"
if ($label.IntegerData(1) -ne $action.IntegerData(1) -or
    $label.IntegerData(2) -lt 18 -or $action.IntegerData(2) -lt 28) {
    throw 'The Chinese status line needs a full label and room for a wrapped action.'
}
foreach ($text in $label, $action) {
    if ($text.IntegerData(1) + $text.IntegerData(2) + 5 -gt $bar.IntegerData(1)) {
        throw 'The progress bar is too close to the status text.'
    }
}
Get-InstallerRow "SELECT * FROM EventMapping WHERE Dialog_='HLProgress' AND Control_='ActionText' AND Event='ActionText' AND Attribute='Text'" | Out-Null
Get-InstallerRow "SELECT * FROM EventMapping WHERE Dialog_='HLProgress' AND Control_='ProgressBar' AND Event='SetProgress' AND Attribute='Progress'" | Out-Null
Get-InstallerRow "SELECT * FROM ControlEvent WHERE Dialog_='HLProgress' AND Control_='Cancel' AND Event='SpawnDialog' AND Argument='CancelDlg'" | Out-Null
Get-InstallerRow "SELECT * FROM Shortcut WHERE Directory_='ProgramMenuFolder' AND Component_='MenuIcon' AND Target='[#HLocationExe]'" | Out-Null
Get-InstallerRow "SELECT * FROM Registry WHERE Component_='Application' AND Name='MenuChoiceRecorded'" | Out-Null
Write-Output 'Progress controls, cancel confirmation and Start shortcut passed'

# Evaluate the actual compiled condition using MSI's own string/boolean rules.
$session = $installer.OpenPackage($msi, 1)
$cases = @(
    @{ Name='New install'; Expected=1 },
    @{ Name='First upgrade from legacy'; WIX_UPGRADE_DETECTED='1'; Expected=1 },
    @{ Name='Upgrade with opt-out'; WIX_UPGRADE_DETECTED='1'; HLMENUCONFIGURED='1'; Expected=0 },
    @{ Name='Repair with shortcut'; Installed='1'; HLOLDMENU='1'; HLMENUCONFIGURED='1'; Expected=1 },
    @{ Name='Repair with opt-out'; Installed='1'; HLMENUCONFIGURED='1'; Expected=0 },
    @{ Name='Command line opt-out'; HLMENU='0'; HLOLDMENU='1'; Expected=0 }
)
foreach ($sequence in 'InstallUISequence', 'InstallExecuteSequence') {
    $setMenu = Get-InstallerRow "SELECT Condition FROM $sequence WHERE Action='SetHLMENU'"
    foreach ($case in $cases) {
        foreach ($key in 'Installed','WIX_UPGRADE_DETECTED','HLMENUCONFIGURED','HLOLDMENU','HLMENU') {
            $session.GetType().InvokeMember('Property','SetProperty',$null,$session,@($key,[string]$case[$key]))
        }
        if ($session.EvaluateCondition($setMenu.StringData(1)) -ne $case.Expected) {
            throw "$sequence failed the Start menu case '$($case.Name)'"
        }
    }
    Write-Output "$sequence passed $($cases.Count) Start menu cases"
}
