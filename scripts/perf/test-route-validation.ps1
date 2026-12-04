$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'route-validation.ps1')

$passed = 0
function Assert-Pass([string]$Name, [scriptblock]$Action) {
    & $Action
    $script:passed++
    Write-Output "[PASS] $Name"
}
function Get-ValidationError([scriptblock]$Action) {
    try { & $Action | Out-Null; return $null }
    catch { return $_.Exception.Message }
}

Assert-Pass 'Case A: one valid route is accepted and normalized as a one-item string array' {
    $routes = @( (Resolve-SparklandPerfRoutes -Routes @('home')).Routes )
    if ($routes.Count -ne 1 -or $routes[0] -cne 'home') { throw 'Single valid route normalization was incorrect.' }
}

Assert-Pass 'Case B: one valid shop route is accepted as a one-item collection' {
    $routes = @( (Resolve-SparklandPerfRoutes -Routes @('shop')).Routes )
    if ($routes.Count -ne 1 -or $routes[0] -cne 'shop') { throw 'Single shop route normalization was incorrect.' }
}

Assert-Pass 'Case C: multiple valid routes are accepted in input order' {
    $routes = @( (Resolve-SparklandPerfRoutes -Routes @('shop', 'home')).Routes )
    if ($routes.Count -ne 2 -or $routes[0] -cne 'shop' -or $routes[1] -cne 'home') { throw 'Multiple valid route normalization was incorrect.' }
}

Assert-Pass 'Case D: empty route selection fails' {
    $message = Get-ValidationError { Resolve-SparklandPerfRoutes -Routes @() }
    if (-not $message -or $message -notmatch 'At least one route') { throw 'Empty route selection did not produce the expected validation failure.' }
}

Assert-Pass 'Case E: unknown route fails and is named in the error' {
    $message = Get-ValidationError { Resolve-SparklandPerfRoutes -Routes @('not-a-route') }
    if (-not $message -or $message -notmatch 'not-a-route') { throw 'Unknown route was not rejected and identified.' }
}

Assert-Pass 'Case F: mixed valid and invalid routes fails and identifies the invalid input' {
    $message = Get-ValidationError { Resolve-SparklandPerfRoutes -Routes @('home', 'not-a-route') }
    if (-not $message -or $message -notmatch 'not-a-route') { throw 'Mixed route selection did not reject and identify its invalid input.' }
}

if ($passed -ne 6) { throw "Expected six route checks, passed $passed." }
Write-Output "Route validation tests: $passed passed / 0 failed."
