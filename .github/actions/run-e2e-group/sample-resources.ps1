# Prints one line of memory and process counts every 60 s while the Windows tests run. The lines go
# into the test step's own log as they are written, so they are still there when the runner is lost
# and no later step runs. The test step stops this script when the tests finish, by killing it and by
# creating the stop file, in case the kill from Git Bash does not reach the pwsh process.
$stop = Join-Path $env:RUNNER_TEMP 'stop-resource-sampler'
while (-not (Test-Path $stop)) {
    $os = Get-CimInstance Win32_OperatingSystem
    $procs = Get-Process
    $count = { param($name) @($procs | Where-Object Name -eq $name).Count }
    $top = ($procs | Sort-Object WorkingSet64 -Descending | Select-Object -First 3 |
        ForEach-Object { '{0} {1} MB' -f $_.Name, [int]($_.WorkingSet64 / 1MB) }) -join ', '
    '[resources {0:HH:mm:ss}] free {1:N0} MB, committed {2:N0} MB, processes {3}, handles {4:N0}, java {5}, bal {6}, Code {7}, node {8}; largest: {9}' -f
        (Get-Date),
        ($os.FreePhysicalMemory / 1KB),
        (($os.TotalVirtualMemorySize - $os.FreeVirtualMemory) / 1KB),
        $procs.Count,
        ($procs | Measure-Object Handles -Sum).Sum,
        (& $count 'java'), (& $count 'bal'), (& $count 'Code'), (& $count 'node'),
        $top
    for ($i = 0; $i -lt 60 -and -not (Test-Path $stop); $i++) { Start-Sleep -Seconds 1 }
}
