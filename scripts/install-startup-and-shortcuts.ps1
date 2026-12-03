param(
  [switch]$RemoveStartup
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = Split-Path -Parent $PSScriptRoot
$TaskName = 'AI_Website_Detector_AutoStart'
$DesktopPath = [Environment]::GetFolderPath('Desktop')
$StartupFolder = [Environment]::GetFolderPath('Startup')
$StartupShortcut = Join-Path $StartupFolder 'AI Website Detector AutoStart.lnk'
$IconFile = Join-Path $ProjectRoot 'frontend\public\app-icon.ico'

$WshShell = New-Object -ComObject WScript.Shell

function Set-Shortcut {
  param(
    [string]$ShortcutPath,
    [string]$TargetPath,
    [string]$Arguments,
    [string]$Description,
    [int]$WindowStyle = 7
  )
  $Sc = $WshShell.CreateShortcut($ShortcutPath)
  $Sc.TargetPath = $TargetPath
  $Sc.Arguments = $Arguments
  $Sc.WorkingDirectory = $ProjectRoot
  $Sc.WindowStyle = $WindowStyle
  $Sc.Description = $Description
  if (Test-Path $IconFile) {
    $Sc.IconLocation = "$IconFile,0"
  }
  $Sc.Save()
}

if ($RemoveStartup) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  if (Test-Path $StartupShortcut) { Remove-Item $StartupShortcut -Force }
  Write-Output "Removed auto-startup entries."
  exit 0
}

# 1. Create Desktop Launchers (One-Click Start + Chrome, Restart, Stop)
$MainLauncher = Join-Path $DesktopPath 'AI Website Detector.lnk'
$RestartLauncher = Join-Path $DesktopPath 'AI Website Detector - Restart.lnk'
$StopLauncher = Join-Path $DesktopPath 'AI Website Detector - Stop.lnk'

Set-Shortcut -ShortcutPath $MainLauncher `
  -TargetPath 'cmd.exe' `
  -Arguments "/c `"`"$ProjectRoot\start-project.bat`" --open`"" `
  -Description 'Start AI Website Detector services and open http://localhost:5173/ in Google Chrome' `
  -WindowStyle 7

Set-Shortcut -ShortcutPath $RestartLauncher `
  -TargetPath 'cmd.exe' `
  -Arguments "/c `"`"$ProjectRoot\restart-project.bat`" --open`"" `
  -Description 'Restart AI Website Detector services cleanly' `
  -WindowStyle 7

Set-Shortcut -ShortcutPath $StopLauncher `
  -TargetPath 'cmd.exe' `
  -Arguments "/c `"`"$ProjectRoot\stop-project.bat`"`"" `
  -Description 'Stop AI Website Detector services and pause auto-recovery' `
  -WindowStyle 7

Write-Output "Desktop shortcuts created:"
Write-Output "  - $MainLauncher"
Write-Output "  - $RestartLauncher"
Write-Output "  - $StopLauncher"

# 2. Configure Non-Admin Windows Logon Auto-Startup Task (with Startup folder fallback)
$TaskRegistered = $false
try {
  $Action = New-ScheduledTaskAction `
    -Execute 'powershell.exe' `
    -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command `"& '$ProjectRoot\start-project.bat' --silent`"" `
    -WorkingDirectory $ProjectRoot

  $Trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
  $Trigger.Delay = 'PT20S'

  $Principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
  $Settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Hours 0)

  Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $Action `
    -Trigger $Trigger `
    -Principal $Principal `
    -Settings $Settings `
    -Description 'Starts AI Website Detector background supervisor cleanly after Windows logon (no admin required).' `
    -Force | Out-Null

  $TaskRegistered = $true
  Write-Output "Registered Windows Scheduled Task: $TaskName (AtLogOn + 20s delay, Limited/Non-Admin)"
} catch {
  Write-Warning "Scheduled Task registration unavailable ($($_.Exception.Message)); falling back to user Startup shortcut."
}

if (-not $TaskRegistered) {
  Set-Shortcut -ShortcutPath $StartupShortcut `
    -TargetPath 'cmd.exe' `
    -Arguments "/c `"`"$ProjectRoot\start-project.bat`" --silent`"" `
    -Description 'Auto-start AI Website Detector at Windows logon' `
    -WindowStyle 7
  Write-Output "Created Startup folder launcher: $StartupShortcut"
}
