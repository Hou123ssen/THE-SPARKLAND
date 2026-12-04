[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][ValidateRange(1024, 65535)][int]$Port,
    [Parameter(Mandatory = $true)][ValidateSet('cold-document', 'warm-inertia', 'hard-refresh')][string]$CacheMode,
    [Parameter(Mandatory = $true)][ValidateSet('unthrottled', 'desktop', 'mobile')][string]$Profile,
    [Parameter(Mandatory = $true)][ValidateSet('mobile', 'desktop')][string]$Viewport,
    [string[]]$Routes = @('home'),
    [ValidateSet('home-shop', 'shop-pdp', 'collections-detail')][string]$Flow,
    [ValidateRange(1, 10)][int]$Runs = 1,
    [string]$PhpPath,
    [string]$EvidenceDir = $env:SPARKLAND_PERF_EVIDENCE_DIR,
    [switch]$RequireQuiescentHost
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'process-policy.ps1')
function Assert-ExternalEvidencePath([string]$PathToCheck, [string]$WorktreeRoot) {
    $fullPath = [IO.Path]::GetFullPath($PathToCheck).TrimEnd('\')
    $rootPrefix = $WorktreeRoot.TrimEnd('\') + '\'
    if ($fullPath.Equals($WorktreeRoot, [StringComparison]::OrdinalIgnoreCase) -or $fullPath.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Evidence directory must be outside the Vite-watched worktree.'
    }
    $cursor = $fullPath
    while (-not (Test-Path -LiteralPath $cursor)) {
        $parent = Split-Path -Parent $cursor
        if (-not $parent -or $parent -eq $cursor) { throw "Cannot resolve evidence directory ancestry: $fullPath" }
        $cursor = $parent
    }
    while ($cursor) {
        $item = Get-Item -Force -LiteralPath $cursor -ErrorAction Stop
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw "Evidence path traverses a link/reparse point; refusing to write artifacts: $cursor" }
        $parent = Split-Path -Parent $cursor
        if (-not $parent -or $parent -eq $cursor) { break }
        $cursor = $parent
    }
}
function Test-ProcessDescendant([int]$CandidatePid, [int]$AncestorPid) {
    $processes = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue)
    $byId = @{}
    foreach ($process in $processes) { $byId[[int]$process.ProcessId] = $process }
    $cursor = $byId[$CandidatePid]
    $seen = @{}
    while ($cursor -and $cursor.ParentProcessId -and -not $seen.ContainsKey([int]$cursor.ProcessId)) {
        $seen[[int]$cursor.ProcessId] = $true
        $parentId = [int]$cursor.ParentProcessId
        if ($parentId -eq $AncestorPid) { return $true }
        $cursor = $byId[$parentId]
    }
    return $false
}

$ExpectedRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..')).TrimEnd('\')
$Root = (git rev-parse --show-toplevel).Trim()
if ([IO.Path]::GetFullPath($Root).TrimEnd('\') -ne $ExpectedRoot) { throw "Wrong worktree: $Root" }
Set-Location $Root
$origin = (git remote get-url origin).Trim()
if ($origin -notmatch '(?i)(^|[:/])Hou123ssen/THE-SPARKLAND(?:\.git)?$') { throw "Unexpected Git origin '$origin'; refusing to run the Sparkland performance harness." }
$Branch = (git branch --show-current).Trim()
if ($Branch -ne 'perf/retroactive-remediation') { throw "Wrong branch: $Branch" }
$Head = (git rev-parse HEAD).Trim()

$status = @(git status --short --untracked-files=all)
$outsideHarness = @($status | Where-Object { $_ -notmatch '^\?\? scripts/perf/' -and $_ -notmatch '^.{2} scripts/perf/' })
if ($outsideHarness.Count -gt 0) { throw "Worktree has changes outside scripts/perf; refusing to measure: $($outsideHarness -join '; ')" }
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { throw 'Staged changes are present; local measurements require an unstaged harness-only worktree.' }
$evidence = if ($EvidenceDir) { [IO.Path]::GetFullPath($EvidenceDir) } else { Join-Path ([IO.Path]::GetTempPath()) 'sparkland-perf-evidence' }
Assert-ExternalEvidencePath $evidence $ExpectedRoot

if (-not $PhpPath) {
    $phpCommand = Get-Command php84.exe -ErrorAction SilentlyContinue
    if (-not $phpCommand) { $phpCommand = Get-Command php.exe -ErrorAction SilentlyContinue }
    if (-not $phpCommand) { throw 'PHP was not found on PATH. Supply -PhpPath to a PHP 8.4 executable.' }
    $PhpPath = $phpCommand.Source
}
if (-not (Test-Path -LiteralPath $PhpPath -PathType Leaf)) { throw "PHP executable not found: $PhpPath" }
$phpVersion = (& $PhpPath -r 'echo PHP_VERSION;').Trim()
if ($LASTEXITCODE -ne 0 -or $phpVersion -notmatch '^8\.4\.') { throw "PHP 8.4 is required; found '$phpVersion'." }
$appKey = [Environment]::GetEnvironmentVariable('APP_KEY', 'Process')
if (-not $appKey -and (Test-Path '.env' -PathType Leaf)) {
    $keyLine = Get-Content '.env' | Where-Object { $_ -match '^\s*APP_KEY\s*=' } | Select-Object -First 1
    if ($keyLine) { $appKey = ($keyLine -replace '^\s*APP_KEY\s*=\s*', '').Trim().Trim('"').Trim("'") }
}
if (-not $appKey) { throw 'APP_KEY is missing or empty. Set it in the local worktree environment; its value will not be displayed.' }
$node = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $node) { throw 'node.exe is required.' }
if (-not (Test-Path 'node_modules/playwright/package.json')) { throw 'Project Playwright dependency is missing; no installation was attempted.' }
if (-not (Test-Path 'vendor/autoload.php')) { throw 'Composer dependencies are missing; no installation was attempted.' }
$databaseFile = Get-Item 'database/visual-qa.sqlite' -ErrorAction SilentlyContinue
if (-not $databaseFile -or -not $databaseFile.Exists) { throw 'Expected isolated database database/visual-qa.sqlite is missing; no database was created.' }
if (($databaseFile.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'The Visual-QA database path is a link/reparse point. Refusing to risk the canonical database.' }
$databaseDirectory = Get-Item 'database' -ErrorAction Stop
if (($databaseDirectory.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'The database directory is a link/reparse point. Refusing to risk the canonical database.' }
if (-not (Test-Path 'public/build/manifest.json' -PathType Leaf)) { throw 'Production Vite manifest is missing; build the app before running this harness.' }
$manifest = Get-Content 'public/build/manifest.json' -Raw | ConvertFrom-Json
foreach ($entry in $manifest.PSObject.Properties) {
    $files = @()
    if ($entry.Value.file) { $files += $entry.Value.file }
    if ($entry.Value.css) { $files += @($entry.Value.css) }
    foreach ($file in $files) {
        $assetPath = Join-Path 'public/build' ($file -replace '/', '\')
        if (-not (Test-Path -LiteralPath $assetPath -PathType Leaf)) { throw "Production Vite manifest references a missing build asset: $file" }
    }
}
if (Test-Path 'bootstrap/cache/config.php') { throw 'Cached Laravel config is present and could override process-level runtime settings. Clear it through the approved local workflow, then retry.' }
Assert-AuditPublicHotAbsent (Join-Path $Root 'public/hot')
foreach ($directory in @('storage/framework/cache', 'storage/framework/sessions', 'storage/framework/views', 'storage/logs')) {
    if (-not (Test-Path $directory -PathType Container)) { throw "Required runtime directory is missing: $directory" }
}

$netstat = @(netstat.exe -ano -p tcp)
$database = [IO.Path]::GetFullPath('database/visual-qa.sqlite')
$listeners = @($netstat | ForEach-Object {
    if ($_ -match '^\s*TCP\s+\S+:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$') {
        [pscustomobject]@{ Port = [int]$Matches[1]; Pid = [int]$Matches[2] }
    }
})
if ($listeners.Port -contains $Port) {
    $ownerPid = ($listeners | Where-Object Port -eq $Port | Select-Object -First 1).Pid
    $owner = Get-CimInstance Win32_Process -Filter "ProcessId = $ownerPid" -ErrorAction SilentlyContinue
    throw "Port $Port is already listening (PID $ownerPid, command '$($owner.CommandLine)'). Nothing was stopped. Choose a free port."
}
$initialInventory = Get-SparklandServerInventory -RequestedPort $Port
$hostAssessment = Get-SparklandHostAssessment -Servers $initialInventory.servers -UnrelatedSystemListeners $initialInventory.unrelatedSystemListeners -UnresolvedListeners $initialInventory.unresolvedListeners -AuditRoot $ExpectedRoot -AuditDatabasePath $database -RequestedPort $Port -RequireQuiescentHost:$RequireQuiescentHost
foreach ($listener in $hostAssessment.unrelatedSystemListeners) { Write-Output ('UNRELATED SYSTEM LISTENER - {0}:{1}, reported PID {2}, OS {3}, evidence {4}' -f $listener.address, $listener.port, $listener.reportedPid, $listener.osClassification, $listener.evidenceSource) }
foreach ($listener in $hostAssessment.unresolvedListeners) { Write-Output ('UNRESOLVED NON-TARGET LISTENER DIAGNOSTIC - {0}:{1}, reported PID {2}, evidence {3}' -f $listener.address, $listener.port, $listener.reportedPid, $listener.evidenceSource) }
if (-not $hostAssessment.hostQuiescence) {
    $contentionDetails = @($hostAssessment.competingProcesses | ForEach-Object { 'PID {0}, port {1}, type {2}, worktree {3}, database {4}' -f $_.pid, $_.port, $_.processType, $_.worktree, $(if ($_.databasePath) { $_.databasePath } else { $_.databaseConnection }) }) -join '; '
    Write-Warning ('HOST CONTENTION - harness validation only; invalid for local comparison/final benchmark. ' + $contentionDetails)
}

if ($CacheMode -eq 'warm-inertia' -and -not $Flow) { throw 'Warm Inertia mode requires -Flow.' }
if ($CacheMode -ne 'warm-inertia' -and $Flow) { throw '-Flow is only valid with -CacheMode warm-inertia.' }
if ($CacheMode -ne 'warm-inertia' -and ($Routes.Count -eq 0 -or $Routes | Where-Object { $_ -notin @('home', 'shop', 'collections', 'pdp', 'bag', 'checkout') })) {
    throw 'Routes must be selected from home, shop, collections, pdp, bag, checkout.'
}

New-Item -ItemType Directory -Force -Path $evidence | Out-Null
$logOut = Join-Path $evidence "php-serve-$Port-stdout.log"
$logErr = Join-Path $evidence "php-serve-$Port-stderr.log"
$baseUrl = "http://127.0.0.1:$Port"
$oldEnv = @{}
$oldProof = [Environment]::GetEnvironmentVariable('SPARKLAND_PERF_LOCAL_PROOF', 'Process')
$overrides = @{
    APP_ENV = 'production'; APP_DEBUG = 'false'; APP_URL = $baseUrl
    DB_CONNECTION = 'sqlite'; DB_DATABASE = $database
    SESSION_DRIVER = 'file'; CACHE_STORE = 'file'; QUEUE_CONNECTION = 'sync'
    SPARKLAND_PERF_EVIDENCE_DIR = $evidence
}
foreach ($name in $overrides.Keys) { $oldEnv[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
$server = $null
$ownedServerPid = $null
$ownedServerCommandLine = $null
try {
    foreach ($name in $overrides.Keys) { [Environment]::SetEnvironmentVariable($name, $overrides[$name], 'Process') }
    $server = Start-Process -FilePath $PhpPath -ArgumentList @('artisan', 'serve', '--host=127.0.0.1', "--port=$Port") -WorkingDirectory $Root -PassThru -RedirectStandardOutput $logOut -RedirectStandardError $logErr

    $deadline = [DateTime]::UtcNow.AddSeconds(25)
    $response = $null
    while ([DateTime]::UtcNow -lt $deadline) {
        Start-Sleep -Milliseconds 250
        if ($server.HasExited) { throw "Laravel server exited during startup. See external log: $logErr" }
        try { $response = Invoke-WebRequest -Uri "$baseUrl/" -UseBasicParsing -TimeoutSec 2; break } catch { }
    }
    if (-not $response -or [int]$response.StatusCode -ne 200) { throw 'Laravel did not return HTTP 200 before the startup deadline.' }
    if ($response.Content -match '@vite/client|/@react-refresh') { throw 'Laravel served Vite development assets; refusing measurement.' }
    if ($response.Content -notmatch '/build/assets/') { throw 'Built Vite manifest assets were not found in the HTML response.' }
    $listener = @(netstat.exe -ano -p tcp | ForEach-Object { if ($_ -match "^\s*TCP\s+\S+:$Port\s+\S+\s+LISTENING\s+(\d+)\s*$") { [int]$Matches[1] } }) | Select-Object -First 1
    if (-not $listener) { throw "No listening PID found for local server port $Port." }
    $listenerPid = [int]$listener
    $serverInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $listenerPid" -ErrorAction SilentlyContinue
    $expectedPhp = [IO.Path]::GetFullPath($PhpPath)
    $actualPhp = if ($serverInfo.ExecutablePath) { [IO.Path]::GetFullPath($serverInfo.ExecutablePath) } else { '' }
    $ownsWorktreeServer = $serverInfo -and $serverInfo.Name -eq 'php.exe' -and (Test-ProcessDescendant $listenerPid $server.Id) -and
        $actualPhp -eq $expectedPhp -and $serverInfo.CommandLine -match "-S\s+127\.0\.0\.1:$Port" -and
        $serverInfo.CommandLine.IndexOf($ExpectedRoot, [StringComparison]::OrdinalIgnoreCase) -ge 0
    if (-not $ownsWorktreeServer) {
        throw "Responding listener PID $listenerPid could not be proven to be the PHP 8.4 server started from this worktree. No measurement will run."
    }
    $ownedServerPid = $listenerPid
    $ownedServerCommandLine = $serverInfo.CommandLine

    $localClassification = 'LOCAL LAB ' + [char]0x2014 + ' NOT VALID FOR PRODUCTION BACKEND CLAIMS'
    $activeInventory = Get-SparklandServerInventory -RequestedPort $Port -ExcludePid @($server.Id, $ownedServerPid)
    $hostAssessment = Get-SparklandHostAssessment -Servers $activeInventory.servers -UnrelatedSystemListeners $activeInventory.unrelatedSystemListeners -UnresolvedListeners $activeInventory.unresolvedListeners -AuditRoot $ExpectedRoot -AuditDatabasePath $database -RequestedPort $Port -RequireQuiescentHost:$RequireQuiescentHost
    foreach ($listener in $hostAssessment.unrelatedSystemListeners) { Write-Output ('UNRELATED SYSTEM LISTENER - {0}:{1}, reported PID {2}, OS {3}, evidence {4}' -f $listener.address, $listener.port, $listener.reportedPid, $listener.osClassification, $listener.evidenceSource) }
    foreach ($listener in $hostAssessment.unresolvedListeners) { Write-Output ('UNRESOLVED NON-TARGET LISTENER DIAGNOSTIC - {0}:{1}, reported PID {2}, evidence {3}' -f $listener.address, $listener.port, $listener.reportedPid, $listener.evidenceSource) }
    if (-not $hostAssessment.hostQuiescence) {
        $contentionDetails = @($hostAssessment.competingProcesses | ForEach-Object { 'PID {0}, port {1}, type {2}, worktree {3}, database {4}' -f $_.pid, $_.port, $_.processType, $_.worktree, $(if ($_.databasePath) { $_.databasePath } else { $_.databaseConnection }) }) -join '; '
        Write-Warning ('HOST CONTENTION - harness validation only; invalid for local comparison/final benchmark. ' + $contentionDetails)
    }
    $proof = [ordered]@{ worktree = $ExpectedRoot; branch = $Branch; head = $Head; port = $Port; php = $expectedPhp; phpVersion = $phpVersion; pid = $ownedServerPid; serverCommandLine = $serverInfo.CommandLine; environment = $localClassification; requireQuiescentHost = [bool]$RequireQuiescentHost; hostQuiescence = $hostAssessment.hostQuiescence; competingProcesses = @($hostAssessment.competingProcesses); unrelatedSystemListeners = @($hostAssessment.unrelatedSystemListeners); unresolvedListeners = @($hostAssessment.unresolvedListeners); validFor = $hostAssessment.validFor } | ConvertTo-Json -Compress -Depth 8
    $env:SPARKLAND_PERF_LOCAL_PROOF = $proof
    $nodeArgs = @('scripts/perf/measure.mjs', '--environment', 'local-lab', '--base-url', $baseUrl, '--profile', $Profile, '--viewport', $Viewport, '--cache-mode', $CacheMode)
    if ($CacheMode -eq 'warm-inertia') { $nodeArgs += @('--flow', $Flow) }
    else { $nodeArgs += @('--routes', ($Routes -join ','), '--runs', [string]$Runs) }
    & $node.Source @nodeArgs
    if ($LASTEXITCODE -ne 0) { throw "Browser measurement failed with exit code $LASTEXITCODE." }
}
finally {
    [Environment]::SetEnvironmentVariable('SPARKLAND_PERF_LOCAL_PROOF', $oldProof, 'Process')
    foreach ($name in $overrides.Keys) { [Environment]::SetEnvironmentVariable($name, $oldEnv[$name], 'Process') }
    if ($ownedServerPid) {
        $listenerStillOwned = @(netstat.exe -ano -p tcp | ForEach-Object { if ($_ -match "^\s*TCP\s+\S+:$Port\s+\S+\s+LISTENING\s+(\d+)\s*$") { [int]$Matches[1] } }) | Select-Object -First 1
        if ($listenerStillOwned -eq $ownedServerPid) {
            $owned = Get-CimInstance Win32_Process -Filter "ProcessId = $ownedServerPid" -ErrorAction SilentlyContinue
            $ownedExe = if ($owned.ExecutablePath) { [IO.Path]::GetFullPath($owned.ExecutablePath) } else { '' }
            if (Test-OwnedServerIdentity -ProcessInfo $owned -ExpectedPid $ownedServerPid -ListenerPid $listenerStillOwned -ExpectedPhp $PhpPath -ExpectedCommandLine $ownedServerCommandLine -ExpectedRoot $ExpectedRoot -ExpectedPort $Port) { Stop-Process -Id $ownedServerPid -Force -ErrorAction SilentlyContinue }
            else { Write-Warning "Server cleanup skipped: PID $ownedServerPid no longer matches the launched PHP listener." }
        }
    }
    if ($server) {
        if (-not $ownedServerPid) {
            $children = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
                $_.Name -eq 'php.exe' -and $_.CommandLine -match "-S\s+127\.0\.0\.1:$Port" -and $_.CommandLine.IndexOf($ExpectedRoot, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and (Test-ProcessDescendant ([int]$_.ProcessId) $server.Id)
            })
            foreach ($child in $children) {
                $portOwner = @(netstat.exe -ano -p tcp | ForEach-Object { if ($_ -match "^\s*TCP\s+\S+:$Port\s+\S+\s+LISTENING\s+(\d+)\s*$") { [int]$Matches[1] } }) | Select-Object -First 1
                $childInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $([int]$child.ProcessId)" -ErrorAction SilentlyContinue
                $isDescendant = Test-ProcessDescendant ([int]$child.ProcessId) $server.Id
                if ((Test-WrapperChildServerIdentity -ProcessInfo $childInfo -ListenerPid $portOwner -ExpectedPhp $PhpPath -ExpectedRoot $ExpectedRoot -ExpectedPort $Port -IsDescendant $isDescendant) -and $portOwner -eq [int]$child.ProcessId) {
                    Stop-Process -Id ([int]$child.ProcessId) -Force -ErrorAction SilentlyContinue
                }
            }
        }
        if (-not $server.HasExited) {
            $rootProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $($server.Id)" -ErrorAction SilentlyContinue
            $rootExe = if ($rootProcess.ExecutablePath) { [IO.Path]::GetFullPath($rootProcess.ExecutablePath) } else { '' }
            if ($rootProcess -and $rootProcess.Name -eq 'php.exe' -and $rootExe -eq [IO.Path]::GetFullPath($PhpPath) -and $rootProcess.CommandLine -match 'artisan serve' -and $rootProcess.CommandLine -match "--port=$Port") { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }
            else { Write-Warning 'Laravel supervisor cleanup skipped because process identity changed.' }
        }
    }
}
