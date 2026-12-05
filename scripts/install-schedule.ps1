$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$node = (Get-Command node.exe -ErrorAction Stop).Source
$taskName = 'ghim-cap-nhat-gia'
$action = New-ScheduledTaskAction -Execute $node -Argument 'worker/update-prices.mjs' -WorkingDirectory $root
$morning = New-ScheduledTaskTrigger -Daily -At '07:30'
$evening = New-ScheduledTaskTrigger -Daily -At '19:30'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -RunOnlyIfNetworkAvailable -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($morning, $evening) -Settings $settings -Description 'Cap nhat gia ve ghim va dang Firebase Hosting' -Force
