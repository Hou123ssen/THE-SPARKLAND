function Get-ProcessWorktree([string]$CommandLine, [string]$ProcessType) {
    $normalized = $CommandLine.Replace('\', '/')
    $marker = if ($ProcessType -eq 'php-server') { '/vendor/laravel/framework/' } else { '/node_modules/' }
    $candidateRoots = [Collections.Generic.List[string]]::new()
    foreach ($match in [regex]::Matches($normalized, '(?i)"(?<quoted>[A-Z]:/[^\"]+)"|(?<bare>[A-Z]:/[^\s"]+)')) {
        $pathToken = if ($match.Groups['quoted'].Success) { $match.Groups['quoted'].Value } else { $match.Groups['bare'].Value }
        $markerIndex = $pathToken.IndexOf($marker, [StringComparison]::OrdinalIgnoreCase)
        if ($markerIndex -le 0) { continue }
        $candidateRoot = $pathToken.Substring(0, $markerIndex).TrimEnd('/')
        try { $candidateRoots.Add([IO.Path]::GetFullPath($candidateRoot.Replace('/', '\')).TrimEnd('\')) }
        catch { return $null }
    }
    $uniqueRoots = @($candidateRoots | Select-Object -Unique)
    if ($uniqueRoots.Count -ne 1) { return $null }
    return $uniqueRoots[0]
}

function Resolve-PathThroughExistingAncestors([string]$Path) {
    $fullPath = [IO.Path]::GetFullPath($Path)
    $cursor = $fullPath
    $suffix = [Collections.Generic.List[string]]::new()
    while (-not (Test-Path -LiteralPath $cursor)) {
        $parent = Split-Path -Parent $cursor
        if (-not $parent -or $parent -eq $cursor) { throw "Cannot resolve path identity: $fullPath" }
        $suffix.Insert(0, (Split-Path -Leaf $cursor))
        $cursor = $parent
    }
    $resolved = (Resolve-Path -LiteralPath $cursor -ErrorAction Stop).Path
    foreach ($part in $suffix) { $resolved = Join-Path $resolved $part }
    return [IO.Path]::GetFullPath($resolved).TrimEnd('\')
}

function Get-WorktreeDatabaseIdentity([string]$Worktree) {
    if (-not $Worktree) { return [pscustomobject]@{ databaseConnection = $null; databasePath = $null; databaseIsolationProven = $false } }
    $envFile = Join-Path $Worktree '.env'
    if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) { return [pscustomobject]@{ databaseConnection = $null; databasePath = $null; databaseIsolationProven = $false } }
    $envItem = Get-Item -Force -LiteralPath $envFile -ErrorAction SilentlyContinue
    if (-not $envItem -or ($envItem.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { return [pscustomobject]@{ databaseConnection = $null; databasePath = $null; databaseIsolationProven = $false } }
    $lines = @(Get-Content -LiteralPath $envFile -ErrorAction SilentlyContinue)
    $urlLines = @($lines | Where-Object { $_ -match '^\s*DB_URL\s*=' })
    $connectionLines = @($lines | Where-Object { $_ -match '^\s*DB_CONNECTION\s*=' })
    $databaseLines = @($lines | Where-Object { $_ -match '^\s*DB_DATABASE\s*=' })
    if ($urlLines.Count -gt 1 -or $connectionLines.Count -gt 1 -or $databaseLines.Count -gt 1) { return [pscustomobject]@{ databaseConnection = $null; databasePath = $null; databaseIsolationProven = $false } }
    $databaseUrl = if ($urlLines.Count) { (($urlLines[0] -replace '^\s*DB_URL\s*=\s*', '').Trim().Trim('"').Trim("'")) } else { '' }
    if ($databaseUrl) { return [pscustomobject]@{ databaseConnection = 'db-url'; databasePath = $null; databaseIsolationProven = $false } }
    $connection = if ($connectionLines.Count) { (($connectionLines[0] -replace '^\s*DB_CONNECTION\s*=\s*', '').Trim().Trim('"').Trim("'").ToLowerInvariant()) } else { 'mysql' }
    if (-not $connection) { return [pscustomobject]@{ databaseConnection = $null; databasePath = $null; databaseIsolationProven = $false } }
    if ($connection -ne 'sqlite') {
        if ($connection -notin @('mysql', 'mariadb', 'pgsql', 'sqlsrv')) { return [pscustomobject]@{ databaseConnection = $connection; databasePath = $null; databaseIsolationProven = $false } }
        return [pscustomobject]@{ databaseConnection = $connection; databasePath = $null; databaseIsolationProven = $true }
    }
    $configuredPath = if ($databaseLines.Count) { (($databaseLines[0] -replace '^\s*DB_DATABASE\s*=\s*', '').Trim().Trim('"').Trim("'")) } else { 'database/database.sqlite' }
    if (-not $configuredPath) { return [pscustomobject]@{ databaseConnection = 'sqlite'; databasePath = $null; databaseIsolationProven = $false } }
    try {
        $databasePath = if ([IO.Path]::IsPathRooted($configuredPath)) { [IO.Path]::GetFullPath($configuredPath) } else { [IO.Path]::GetFullPath((Join-Path $Worktree $configuredPath)) }
        return [pscustomobject]@{ databaseConnection = 'sqlite'; databasePath = $databasePath; databaseIsolationProven = $true }
    } catch { return [pscustomobject]@{ databaseConnection = 'sqlite'; databasePath = $null; databaseIsolationProven = $false } }
}

function Assert-ListenerIsNotRequestedPort(
    [int]$Port,
    [int]$ReportedPid,
    [int]$RequestedPort
) {
    if ($Port -eq $RequestedPort) { throw "Requested measurement port $RequestedPort is occupied by listener PID $ReportedPid; refusing local measurement." }
}

function Get-UnresolvedListenerDisposition(
    [string]$Address,
    [int]$Port,
    [int]$ReportedPid,
    [int]$RequestedPort,
    [string]$OwnerName,
    [string]$EvidenceSource
) {
    Assert-ListenerIsNotRequestedPort -Port $Port -ReportedPid $ReportedPid -RequestedPort $RequestedPort

    if ($OwnerName) {
        $normalizedOwner = [IO.Path]::GetFileName($OwnerName.Trim().Trim('[', ']')).ToLowerInvariant()
        if ($normalizedOwner -ne 'system') {
            throw "Cannot safely identify non-target listener PID $ReportedPid on port $Port (owner '$OwnerName'); refusing local measurement."
        }
        return [pscustomobject]@{
            kind = 'unrelatedSystemListener'
            address = $Address
            port = $Port
            reportedPid = $ReportedPid
            classification = 'UNRELATED_SYSTEM_LISTENER'
            osClassification = $OwnerName.Trim().Trim('[', ']')
            evidenceSource = $EvidenceSource
        }
    }

    return [pscustomobject]@{
        kind = 'unresolvedListener'
        address = $Address
        port = $Port
        reportedPid = $ReportedPid
        classification = 'UNRESOLVED_NON_TARGET_LISTENER'
        evidenceSource = $EvidenceSource
    }
}

function ConvertFrom-VerboseListenerOwnerEvidence([string[]]$Lines) {
    $owners = @{}
    $currentKey = $null
    foreach ($line in @($Lines)) {
        if ($line -match '^\s*TCP\s+(?<local>\S+)\s+(?<remote>\S+)\s+LISTENING\s+(?<pid>\d+)\s*$') {
            $local = $Matches.local
            $processId = [int]$Matches.pid
            $portMatch = [regex]::Match($local, ':(?<port>\d+)$')
            if ($portMatch.Success) { $currentKey = '{0}|{1}|{2}' -f $local, [int]$portMatch.Groups['port'].Value, $processId }
            else { $currentKey = $null }
            continue
        }
        if ($currentKey -and $line -match '^\s*\[(?<owner>[^\]]+)\]\s*$') {
            $owners[$currentKey] = $Matches.owner
            $currentKey = $null
        }
    }
    return $owners
}

function Get-VerboseListenerOwnerEvidence {
    # netstat -b requires elevation on Windows. Use it opportunistically only;
    # the normal inventory remains usable when the OS withholds executable data.
    $lines = @(netstat.exe -abnoq 2>$null)
    if ($LASTEXITCODE -ne 0) { return @{} }
    return ConvertFrom-VerboseListenerOwnerEvidence $lines
}

function Get-SparklandServerInventory([int]$RequestedPort, [int[]]$ExcludePid = @()) {
    if ($RequestedPort -lt 1 -or $RequestedPort -gt 65535) { throw 'An explicit valid requested measurement port is required for listener inventory.' }
    $processes = @{}
    try { $processList = @(Get-CimInstance Win32_Process -ErrorAction Stop) }
    catch { throw "Cannot enumerate process identity safely; refusing local measurement: $($_.Exception.Message)" }
    foreach ($process in $processList) {
        $processes[[int]$process.ProcessId] = $process
    }

    $records = [Collections.Generic.List[object]]::new()
    $unrelatedSystemListeners = [Collections.Generic.List[object]]::new()
    $unresolvedListeners = [Collections.Generic.List[object]]::new()
    $verboseOwnerEvidence = $null
    $verboseOwnerEvidenceAttempted = $false
    $seen = @{}
    $netstatLines = @(netstat.exe -ano -p tcp 2>&1)
    if ($LASTEXITCODE -ne 0 -or $netstatLines.Count -eq 0) { throw 'Cannot enumerate listening-port ownership safely; refusing local measurement.' }
    foreach ($line in $netstatLines) {
        if ($line -notmatch '^\s*TCP\s+(\S+)\s+\S+\s+LISTENING\s+(\d+)\s*$') { continue }
        $address = [string]$Matches[1]
        $listenerProcessId = [int]$Matches[2]
        $portMatch = [regex]::Match($address, ':(\d+)$')
        if (-not $portMatch.Success) { continue }
        $port = [int]$portMatch.Groups[1].Value
        if ($ExcludePid -contains $listenerProcessId -or $seen.ContainsKey("$listenerProcessId`:$port")) { continue }
        $seen["$listenerProcessId`:$port"] = $true
        Assert-ListenerIsNotRequestedPort -Port $port -ReportedPid $listenerProcessId -RequestedPort $RequestedPort
        $process = $processes[$listenerProcessId]
        if (-not $process) {
            $ownerKey = '{0}|{1}|{2}' -f $address, $port, $listenerProcessId
            if (-not $verboseOwnerEvidenceAttempted) { $verboseOwnerEvidence = Get-VerboseListenerOwnerEvidence; $verboseOwnerEvidenceAttempted = $true }
            $ownerName = if ($verboseOwnerEvidence.ContainsKey($ownerKey)) { [string]$verboseOwnerEvidence[$ownerKey] } else { $null }
            $evidenceSource = if ($ownerName) { 'netstat -abnoq' } else { 'netstat -ano -p tcp; PID absent from Win32_Process snapshot; no executable metadata available' }
            $disposition = Get-UnresolvedListenerDisposition -Address $address -Port $port -ReportedPid $listenerProcessId -RequestedPort $RequestedPort -OwnerName $ownerName -EvidenceSource $evidenceSource
            if ($disposition.kind -eq 'unrelatedSystemListener') { $unrelatedSystemListeners.Add($disposition) }
            else { $unresolvedListeners.Add($disposition) }
            continue
        }
        if ($process.Name -notin @('php.exe', 'node.exe')) { continue }

        $commandLine = [string]$process.CommandLine
        $processType = $null
        if ($process.Name -eq 'php.exe' -and $commandLine -match '(?i)(?:artisan\s+serve|\s-S\s+.*server\.php)') { $processType = 'php-server' }
        elseif ($process.Name -eq 'node.exe' -and $commandLine -match '(?i)(?:vite\.js|node_modules[\\/]\.bin[\\/].*vite)') { $processType = 'vite' }
        else { $processType = 'unknown-php-node-server' }

        $worktree = if ($processType -eq 'unknown-php-node-server') { $null } else { Get-ProcessWorktree $commandLine $processType }
        $databaseIdentity = if ($processType -eq 'php-server') { Get-WorktreeDatabaseIdentity $worktree } else { [pscustomobject]@{ databaseConnection = $null; databasePath = $null; databaseIsolationProven = $true } }
        $records.Add([pscustomobject]@{
            pid = $listenerProcessId
            port = $port
            processType = $processType
            worktree = $worktree
            databaseConnection = $databaseIdentity.databaseConnection
            databasePath = $databaseIdentity.databasePath
            databaseIsolationProven = [bool]$databaseIdentity.databaseIsolationProven
            commandLine = $commandLine
        })
    }
    return [pscustomobject]@{
        servers = @($records.ToArray())
        unrelatedSystemListeners = @($unrelatedSystemListeners.ToArray())
        unresolvedListeners = @($unresolvedListeners.ToArray())
    }
}

function Get-SparklandHostAssessment(
    [object[]]$Servers,
    [string]$AuditRoot,
    [string]$AuditDatabasePath,
    [int]$RequestedPort,
    [object[]]$UnrelatedSystemListeners = @(),
    [object[]]$UnresolvedListeners = @(),
    [switch]$RequireQuiescentHost
) {
    function Format-ServerIdentity([object]$Server) {
        $databaseLabel = if ($Server.databasePath) { [string]$Server.databasePath } elseif ($Server.databaseConnection) { [string]$Server.databaseConnection } else { 'unknown' }
        return "PID $($Server.pid), port $($Server.port), type $($Server.processType), worktree $($Server.worktree), database $databaseLabel"
    }
    $root = Resolve-PathThroughExistingAncestors $AuditRoot
    $auditDatabase = Resolve-PathThroughExistingAncestors $AuditDatabasePath
    $classified = foreach ($server in @($Servers)) {
        $serverRoot = if ($server.worktree) { Resolve-PathThroughExistingAncestors ([string]$server.worktree) } else { $null }
        $isTargetPort = [int]$server.port -eq $RequestedPort
        $isTargetRoot = $serverRoot -and [string]::Equals($serverRoot, $root, [StringComparison]::OrdinalIgnoreCase)
        $databasePath = if ($server.databasePath) { Resolve-PathThroughExistingAncestors ([string]$server.databasePath) } else { $null }
        $databaseConflict = $server.processType -eq 'php-server' -and (-not $server.databaseIsolationProven -or ($databasePath -and [string]::Equals($databasePath, $auditDatabase, [StringComparison]::OrdinalIgnoreCase)))
        $classification = if ($isTargetPort -or $isTargetRoot -or -not $serverRoot -or $databaseConflict) { 'MEASUREMENT_CONFLICT' } else { 'SAFE_ISOLATED_HOST_CONTENTION' }
        [pscustomobject]@{
            pid = [int]$server.pid
            port = [int]$server.port
            processType = [string]$server.processType
            worktree = $serverRoot
            databaseConnection = $server.databaseConnection
            databasePath = $databasePath
            databaseIsolationProven = [bool]$server.databaseIsolationProven
            classification = $classification
        }
    }
    $classified = @($classified)
    foreach ($listener in @($UnrelatedSystemListeners)) {
        if ($listener.classification -ne 'UNRELATED_SYSTEM_LISTENER' -or -not $listener.address -or [int]$listener.port -eq $RequestedPort -or
            [int]$listener.reportedPid -lt 1 -or [string]$listener.osClassification -cne 'System' -or [string]$listener.evidenceSource -cne 'netstat -abnoq') {
            throw 'Invalid unrelated OS listener evidence; refusing local measurement.'
        }
    }
    foreach ($listener in @($UnresolvedListeners)) {
        if ($listener.classification -ne 'UNRESOLVED_NON_TARGET_LISTENER' -or -not $listener.address -or [int]$listener.port -eq $RequestedPort -or
            [int]$listener.reportedPid -lt 1 -or -not $listener.evidenceSource) {
            throw 'Invalid unresolved listener diagnostic; refusing local measurement.'
        }
    }
    $conflicts = @($classified | Where-Object classification -eq 'MEASUREMENT_CONFLICT')
    if ($conflicts.Count) {
        $conflictDetails = (@($conflicts | ForEach-Object { Format-ServerIdentity $_ }) -join '; ')
        throw "Process isolation conflict: $conflictDetails"
    }
    $quiescent = $classified.Count -eq 0
    if ($RequireQuiescentHost -and -not $quiescent) {
        $contentionDetails = (@($classified | ForEach-Object { Format-ServerIdentity $_ }) -join '; ')
        throw "Strict measurement refused: unrelated Sparkland servers are active: $contentionDetails"
    }
    return [pscustomobject]@{
        hostQuiescence = $quiescent
        competingProcesses = $classified
        unrelatedSystemListeners = @($UnrelatedSystemListeners)
        unresolvedListeners = @($UnresolvedListeners)
        validFor = [pscustomobject]@{
            harnessValidation = $true
            relativeLocalComparison = $quiescent
            finalControlledBenchmark = $quiescent
        }
    }
}

function Assert-AuditPublicHotAbsent([string]$Path) {
    if (Test-Path -LiteralPath $Path) { throw "Production-build safety refused: public/hot exists in the audit worktree: $Path. No hot file was changed." }
}

function Test-OwnedServerIdentity(
    [object]$ProcessInfo,
    [int]$ExpectedPid,
    [int]$ListenerPid,
    [string]$ExpectedPhp,
    [string]$ExpectedCommandLine,
    [string]$ExpectedRoot,
    [int]$ExpectedPort
) {
    if (-not $ProcessInfo -or [int]$ProcessInfo.ProcessId -ne $ExpectedPid -or $ListenerPid -ne $ExpectedPid) { return $false }
    if ($ProcessInfo.Name -ne 'php.exe' -or [string]$ProcessInfo.CommandLine -cne $ExpectedCommandLine) { return $false }
    if (-not $ProcessInfo.ExecutablePath -or [IO.Path]::GetFullPath($ProcessInfo.ExecutablePath) -ne [IO.Path]::GetFullPath($ExpectedPhp)) { return $false }
    if ($ProcessInfo.CommandLine -notmatch "-S\s+127\.0\.0\.1:$ExpectedPort" -or $ProcessInfo.CommandLine.IndexOf($ExpectedRoot, [StringComparison]::OrdinalIgnoreCase) -lt 0) { return $false }
    return $true
}

function Test-WrapperChildServerIdentity(
    [object]$ProcessInfo,
    [int]$ListenerPid,
    [string]$ExpectedPhp,
    [string]$ExpectedRoot,
    [int]$ExpectedPort,
    [bool]$IsDescendant
) {
    if (-not $ProcessInfo -or -not $IsDescendant -or [int]$ProcessInfo.ProcessId -ne $ListenerPid) { return $false }
    if ($ProcessInfo.Name -ne 'php.exe' -or -not $ProcessInfo.ExecutablePath) { return $false }
    if ([IO.Path]::GetFullPath($ProcessInfo.ExecutablePath) -ne [IO.Path]::GetFullPath($ExpectedPhp)) { return $false }
    if ($ProcessInfo.CommandLine -notmatch "-S\s+127\.0\.0\.1:$ExpectedPort" -or $ProcessInfo.CommandLine.IndexOf($ExpectedRoot, [StringComparison]::OrdinalIgnoreCase) -lt 0) { return $false }
    return $true
}
