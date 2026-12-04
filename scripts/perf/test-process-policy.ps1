$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'process-policy.ps1')

$auditRoot = Join-Path ([IO.Path]::GetTempPath()) 'sparkland-audit-policy-target'
$otherRoot = Join-Path ([IO.Path]::GetTempPath()) 'sparkland-other-worktree'
$auditDatabase = Join-Path $auditRoot 'database/visual-qa.sqlite'
$otherDatabase = Join-Path $otherRoot 'database/visual-qa.sqlite'
$passed = 0

function Assert-Pass([string]$Name, [scriptblock]$Action) {
    & $Action
    $script:passed++
    Write-Output "[PASS] $Name"
}

function Assert-Throws([scriptblock]$Action) {
    try { & $Action; return $false } catch { return $true }
}

$otherServer = @(
    [pscustomobject]@{ pid = 21001; port = 5177; processType = 'vite'; worktree = $otherRoot; databaseConnection = $null; databasePath = $null; databaseIsolationProven = $true; commandLine = 'vite --port 5177' },
    [pscustomobject]@{ pid = 21005; port = 8123; processType = 'php-server'; worktree = $otherRoot; databaseConnection = 'sqlite'; databasePath = $otherDatabase; databaseIsolationProven = $true; commandLine = 'php server.php' }
)
Assert-Pass 'Case A: separate worktree/port is recorded as safe host contention for Gate A' {
    $assessment = Get-SparklandHostAssessment -Servers $otherServer -AuditRoot $auditRoot -AuditDatabasePath $auditDatabase -RequestedPort 8147
    if ($assessment.hostQuiescence -or @($assessment.competingProcesses | Where-Object classification -ne 'SAFE_ISOLATED_HOST_CONTENTION').Count -gt 0 -or -not $assessment.validFor.harnessValidation -or $assessment.validFor.relativeLocalComparison -or $assessment.validFor.finalControlledBenchmark) { throw 'Case A assessment is incorrect.' }
}

Assert-Pass 'Case A: authoritative unrelated System listener is diagnostic only and does not count as Sparkland contention' {
    $ownerMap = ConvertFrom-VerboseListenerOwnerEvidence @(' TCP 127.0.0.1:49123 0.0.0.0:0 LISTENING 32190', '  [System]')
    $ownerName = $ownerMap['127.0.0.1:49123|49123|32190']
    $disposition = Get-UnresolvedListenerDisposition -Address '127.0.0.1:49123' -Port 49123 -ReportedPid 32190 -RequestedPort 8147 -OwnerName $ownerName -EvidenceSource 'netstat -abnoq'
    $assessment = Get-SparklandHostAssessment -Servers @() -UnrelatedSystemListeners @($disposition) -AuditRoot $auditRoot -AuditDatabasePath $auditDatabase -RequestedPort 8147
    if ($disposition.classification -ne 'UNRELATED_SYSTEM_LISTENER' -or $assessment.hostQuiescence -ne $true -or -not $assessment.validFor.harnessValidation -or $assessment.unrelatedSystemListeners.Count -ne 1) { throw 'Unrelated System evidence affected host contention or was not recorded.' }
}

Assert-Pass 'Case B: unresolved listener on the requested port is a hard failure' {
    foreach ($owner in @($null, 'php.exe', '[System]')) {
        if (-not (Assert-Throws { Assert-ListenerIsNotRequestedPort -Port 8147 -ReportedPid 32191 -RequestedPort 8147 })) { throw "Requested-port listener with owner '$owner' was accepted." }
    }
    if (-not (Assert-Throws { Get-UnresolvedListenerDisposition -Address '127.0.0.1' -Port 8147 -ReportedPid 32191 -RequestedPort 8147 -OwnerName $null -EvidenceSource 'synthetic netstat fixture' })) { throw 'Unresolved requested-port listener was accepted.' }
}

Assert-Pass 'Case C: unresolved PHP, Node, or Vite owner on another port remains a hard failure' {
    foreach ($owner in @('php.exe', 'node.exe', 'vite.exe', 'nginx.exe')) {
        if (-not (Assert-Throws { Get-UnresolvedListenerDisposition -Address '127.0.0.1' -Port 49124 -ReportedPid 32192 -RequestedPort 8147 -OwnerName $owner -EvidenceSource 'synthetic elevated netstat -abnoq fixture' })) { throw "Unresolved server candidate '$owner' was accepted." }
    }
}

Assert-Pass 'Non-target listener without authoritative owner remains unresolved diagnostic, not a System classification' {
    $disposition = Get-UnresolvedListenerDisposition -Address '127.0.0.1' -Port 49125 -ReportedPid 32193 -RequestedPort 8147 -OwnerName $null -EvidenceSource 'synthetic fixture'
    $assessment = Get-SparklandHostAssessment -Servers @() -UnresolvedListeners @($disposition) -AuditRoot $auditRoot -AuditDatabasePath $auditDatabase -RequestedPort 8147
    if ($disposition.classification -ne 'UNRESOLVED_NON_TARGET_LISTENER' -or $disposition.kind -ne 'unresolvedListener' -or $assessment.hostQuiescence -ne $true -or $assessment.unresolvedListeners.Count -ne 1) { throw 'Unknown owner was mislabeled or counted as Sparkland host contention.' }
}

Assert-Pass 'Case B: requested port occupied is a hard isolation failure' {
    if (-not (Assert-Throws { Get-SparklandHostAssessment -Servers @([pscustomobject]@{ pid = 21002; port = 8147; processType = 'php-server'; worktree = $otherRoot; databaseConnection = 'sqlite'; databasePath = $otherDatabase; databaseIsolationProven = $true }) -AuditRoot $auditRoot -AuditDatabasePath $auditDatabase -RequestedPort 8147 })) { throw 'Occupied requested port was accepted.' }
}

Assert-Pass 'Case C: process from audit worktree is a hard isolation failure even on another port' {
    if (-not (Assert-Throws { Get-SparklandHostAssessment -Servers @([pscustomobject]@{ pid = 21003; port = 9001; processType = 'php-server'; worktree = $auditRoot; databaseConnection = 'sqlite'; databasePath = $auditDatabase; databaseIsolationProven = $true }) -AuditRoot $auditRoot -AuditDatabasePath $auditDatabase -RequestedPort 8147 })) { throw 'Audit-worktree process was accepted.' }
}

Assert-Pass 'Unidentified Sparkland server is a hard safety conflict' {
    if (-not (Assert-Throws { Get-SparklandHostAssessment -Servers @([pscustomobject]@{ pid = 21004; port = 9002; processType = 'unknown-sparkland-server'; worktree = $null; databaseIsolationProven = $false }) -AuditRoot $auditRoot -AuditDatabasePath $auditDatabase -RequestedPort 8147 })) { throw 'Unidentified server was treated as safe contention.' }
}

Assert-Pass 'PHP server sharing the audit SQLite file is a hard isolation failure' {
    if (-not (Assert-Throws { Get-SparklandHostAssessment -Servers @([pscustomobject]@{ pid = 21006; port = 9003; processType = 'php-server'; worktree = $otherRoot; databaseConnection = 'sqlite'; databasePath = $auditDatabase; databaseIsolationProven = $true }) -AuditRoot $auditRoot -AuditDatabasePath $auditDatabase -RequestedPort 8147 })) { throw 'Shared audit database was accepted.' }
}

Assert-Pass 'PHP server with unresolved database configuration is a hard isolation failure' {
    if (-not (Assert-Throws { Get-SparklandHostAssessment -Servers @([pscustomobject]@{ pid = 21007; port = 9004; processType = 'php-server'; worktree = $otherRoot; databaseConnection = $null; databasePath = $null; databaseIsolationProven = $false }) -AuditRoot $auditRoot -AuditDatabasePath $auditDatabase -RequestedPort 8147 })) { throw 'Unresolved database configuration was accepted.' }
}

Assert-Pass 'PHP and Vite command lines resolve their owning worktree' {
    $phpLine = 'php.exe -S 127.0.0.1:8123 {0}\vendor\laravel\framework\src\Illuminate\Foundation\Console/../resources/server.php' -f $otherRoot
    $viteLine = '"node" "{0}\node_modules\.bin\\..\vite\bin\vite.js" --host 127.0.0.1 --port 5174' -f $auditRoot
    $relativePhpLine = 'php.exe -S 127.0.0.1:8123 vendor/laravel/framework/src/Illuminate/Foundation/Console/../resources/server.php'
    if ((Get-ProcessWorktree $phpLine 'php-server') -ne $otherRoot -or (Get-ProcessWorktree $viteLine 'vite') -ne $auditRoot) { throw 'A known server command line failed worktree extraction.' }
    if (Get-ProcessWorktree $relativePhpLine 'php-server') { throw 'A relative Laravel router path was guessed into a worktree identity.' }
}

$hotRoot = Join-Path ([IO.Path]::GetTempPath()) ("sparkland-hot-policy-" + [guid]::NewGuid().ToString('N'))
try {
    New-Item -ItemType Directory -Force -Path (Join-Path $hotRoot 'public') | Out-Null
    $hotPath = Join-Path $hotRoot 'public/hot'
    Set-Content -LiteralPath $hotPath -Value 'http://127.0.0.1:5177' -NoNewline
    $beforeHot = Get-Content -LiteralPath $hotPath -Raw
    Assert-Pass 'Case D: audit public/hot fails closed without changing the file' {
        if (-not (Assert-Throws { Assert-AuditPublicHotAbsent $hotPath })) { throw 'Audit public/hot was accepted.' }
        if ((Get-Content -LiteralPath $hotPath -Raw) -cne $beforeHot) { throw 'The refusal changed public/hot.' }
    }
} finally {
    if (Test-Path -LiteralPath $hotRoot) { Remove-Item -LiteralPath $hotRoot -Recurse -Force }
}

Assert-Pass 'Case E: strict quiescent-host mode rejects unrelated servers' {
    if (-not (Assert-Throws { Get-SparklandHostAssessment -Servers $otherServer -AuditRoot $auditRoot -AuditDatabasePath $auditDatabase -RequestedPort 8147 -RequireQuiescentHost })) { throw 'Strict mode accepted a contended host.' }
}

$testChild = Start-Process -FilePath $env:ComSpec -ArgumentList @('/c', 'ping -n 30 127.0.0.1 > nul') -PassThru -WindowStyle Hidden
try {
    Start-Sleep -Milliseconds 300
    $childInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $($testChild.Id)" -ErrorAction Stop
    Assert-Pass 'Case F: cleanup identity rejects an unrelated process and leaves it running' {
        $testPhpPath = Join-Path $otherRoot 'php84/php.exe'
        $eligible = Test-OwnedServerIdentity -ProcessInfo $childInfo -ExpectedPid $testChild.Id -ListenerPid $testChild.Id -ExpectedPhp $testPhpPath -ExpectedCommandLine 'unrelated' -ExpectedRoot $auditRoot -ExpectedPort 8147
        if ($eligible) { throw 'Unrelated process passed cleanup identity.' }
        $childEligible = Test-WrapperChildServerIdentity -ProcessInfo $childInfo -ListenerPid $testChild.Id -ExpectedPhp $testPhpPath -ExpectedRoot $auditRoot -ExpectedPort 8147 -IsDescendant $false
        if ($childEligible) { throw 'Unrelated process passed wrapper-child cleanup identity.' }
        if ($testChild.HasExited) { throw 'Unrelated test process was stopped.' }
    }
} finally {
    if (-not $testChild.HasExited) { Stop-Process -Id $testChild.Id -Force -ErrorAction SilentlyContinue }
}

if ($passed -ne 14) { throw "Expected fourteen policy checks, passed $passed." }
Write-Output "Process policy tests: $passed passed / 0 failed."
