# Installs the voice service on Windows and starts it at every sign-in. Run it again after an update.
$ErrorActionPreference = "Stop"
$here = $PSScriptRoot; $name = "Linya voice"
if (-not (Test-Path "$here\.venv")) { uv venv --python 3.12 "$here\.venv" }
uv pip install -q --python "$here\.venv\Scripts\python.exe" -r "$here\requirements.txt"
if (-not (Test-Path "$here\.env")) {
  $b = New-Object byte[] 24; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  [IO.File]::WriteAllText("$here\.env", "VOICE_TOKEN=" + (($b | ForEach-Object { $_.ToString("x2") }) -join "") + "`n")
}
$do = New-ScheduledTaskAction -Execute "$here\.venv\Scripts\pythonw.exe" -Argument "-W ignore server.py" -WorkingDirectory $here
$when = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$how = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit 0 -RestartCount 10 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew -Priority 4 # the default is a low priority, and then the models load ten times slower
if (Get-ScheduledTask $name -ErrorAction SilentlyContinue) { Stop-ScheduledTask $name }
Register-ScheduledTask -TaskName $name -Action $do -Trigger $when -Settings $how -Force | Out-Null
Start-ScheduledTask $name
"$name is running."
