<#
.SYNOPSIS
Bootstraps a local Laravel worktree without copying secrets into Git.
.EXAMPLE
./scripts/bootstrap-worktree.ps1 -TargetWorktree C:\tmp\the-sparkland-checkout-ui -SourceProject 'C:\Users\user\the sparkland'
#>
[CmdletBinding()]
param(
    [string]$TargetWorktree = (Get-Location).Path,
    [string]$SourceProject = "C:\Users\user\the sparkland",
    [switch]$PrepareVisualQa
)

$ErrorActionPreference = "Stop"
$target = (Resolve-Path -LiteralPath $TargetWorktree).Path
$sourceRoot = [IO.Path]::GetFullPath($SourceProject)
if ([string]::Equals([IO.Path]::GetFullPath($target), $sourceRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Worktree bootstrap is refused for the canonical source project."
}
$envPath = Join-Path $target ".env"
$sourceEnv = Join-Path $SourceProject ".env"
$visualDbRelative = "database/visual-qa.sqlite"
$visualDbExpected = [IO.Path]::GetFullPath((Join-Path $target "database\visual-qa.sqlite"))

function Normalize-DbPath([string]$Value, [string]$BasePath) {
    if ([IO.Path]::IsPathRooted($Value)) { return [IO.Path]::GetFullPath($Value) }
    return [IO.Path]::GetFullPath((Join-Path $BasePath $Value))
}

function Assert-VisualQaConfig([string]$ExpectedDatabase) {
    $guardPath = Join-Path $target "storage\framework\qa-db-guard.php"
$guard = @'
<?php
require __DIR__.'/../../vendor/autoload.php';
$app=require __DIR__.'/../../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$configured=realpath(config('database.connections.sqlite.database'));
$expected=realpath(getenv('SPARKLAND_EXPECTED_VISUAL_QA_DB'));
if(config('database.default')!=='sqlite' || config('database.connections.sqlite.url') || !$expected || $configured!==$expected) {
    fwrite(STDERR, "Visual-QA database guard rejected Laravel configuration.".PHP_EOL);
    exit(71);
}
echo "Visual-QA database guard passed.", PHP_EOL;
'@
    [IO.File]::WriteAllText($guardPath, $guard, [Text.UTF8Encoding]::new($false))
    $previous = $env:SPARKLAND_EXPECTED_VISUAL_QA_DB
    $env:SPARKLAND_EXPECTED_VISUAL_QA_DB = $ExpectedDatabase
    try {
        & "C:\php\php84\php.exe" $guardPath
        if ($LASTEXITCODE -ne 0) { throw "Laravel is not configured for the exact disposable Visual-QA database." }
    } finally {
        Remove-Item -LiteralPath $guardPath -Force -ErrorAction SilentlyContinue
        if ($null -eq $previous) { Remove-Item Env:\SPARKLAND_EXPECTED_VISUAL_QA_DB -ErrorAction SilentlyContinue }
        else { $env:SPARKLAND_EXPECTED_VISUAL_QA_DB = $previous }
    }
}

function Status([string]$Name, [bool]$Ok, [string]$Detail = "") {
    $state = if ($Ok) { "PASS" } else { "FAIL" }
    Write-Output ("[{0}] {1}{2}" -f $state, $Name, $(if ($Detail) { ": $Detail" } else { "" }))
    if (-not $Ok) { throw "Bootstrap failed: $Name" }
}

Status "Target worktree" (Test-Path -LiteralPath $target) $target
if (-not (Test-Path -LiteralPath $envPath)) {
    Status "Canonical source .env" (Test-Path -LiteralPath $sourceEnv) $sourceEnv
    Copy-Item -LiteralPath $sourceEnv -Destination $envPath
    Write-Output "[PASS] Copied local environment file (secrets not displayed)."
} else { Write-Output "[PASS] .env already exists; left unchanged." }

$envLines = Get-Content -LiteralPath $envPath
function Set-EnvValue([string[]]$Lines, [string]$Name, [string]$Value) {
    $prefix = "$Name="
    $found = $false
    $result = [Collections.Generic.List[string]]::new()
    foreach ($line in $Lines) {
        if ($line -match ("^" + [regex]::Escape($Name) + "=")) {
            if (-not $found) { $result.Add("$prefix$Value") }
            $found = $true
        } else { $result.Add($line) }
    }
    if (-not $found) { $result.Add("$prefix$Value") }
    return ,$result.ToArray()
}
if ($PrepareVisualQa) {
    if ([string]::Equals([IO.Path]::GetFullPath($target), $sourceRoot, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Visual-QA preparation is refused for the canonical source worktree."
    }
    foreach ($name in @("DB_CONNECTION", "DB_DATABASE", "DB_URL")) {
        $override = [Environment]::GetEnvironmentVariable($name, "Process")
        if ($override) {
            $allowed = if ($name -eq "DB_CONNECTION") { $override.ToLowerInvariant() -eq "sqlite" } elseif ($name -eq "DB_DATABASE") { [string]::Equals((Normalize-DbPath $override $target), $visualDbExpected, [StringComparison]::OrdinalIgnoreCase) } else { $false }
            if (-not $allowed) { throw "Visual-QA preparation refused because process environment $name points elsewhere." }
        }
    }
    $envLines = Set-EnvValue $envLines "DB_CONNECTION" "sqlite"
    $envLines = Set-EnvValue $envLines "DB_DATABASE" $visualDbRelative
    $envLines = Set-EnvValue $envLines "DB_URL" ""
    $envLines = Set-EnvValue $envLines "COMMERCE_LEGACY_PRICE_CURRENCY" "MAD"
    Set-Content -LiteralPath $envPath -Value $envLines
    Write-Output "[PASS] Visual-QA environment configured (secrets not displayed)."
}
$appKey = $envLines | Where-Object { $_ -match '^APP_KEY=' } | Select-Object -First 1
$db = $envLines | Where-Object { $_ -match '^DB_(CONNECTION|DATABASE|HOST|PORT|USERNAME|PASSWORD)=' } | Select-Object -First 1
$dbConnectionLine = $envLines | Where-Object { $_ -match '^DB_CONNECTION=' } | Select-Object -First 1
$dbDatabaseLine = $envLines | Where-Object { $_ -match '^DB_DATABASE=' } | Select-Object -First 1
$dbConnection = if ($dbConnectionLine) { (([string]$dbConnectionLine) -replace '^DB_CONNECTION=', '').Trim().ToLowerInvariant() } else { '' }
$dbDatabase = if ($dbDatabaseLine) { (([string]$dbDatabaseLine) -replace '^DB_DATABASE=', '').Trim() } else { '' }
Status "APP_KEY present" ([bool]($appKey -and $appKey -notmatch '^APP_KEY=\s*$'))
Status "Database configuration present" ([bool]$db)
Status "Runtime directories" ((Test-Path (Join-Path $target "storage")) -and (Test-Path (Join-Path $target "bootstrap\cache")))

if ($dbConnection -eq "sqlite") {
    $targetDb = if ($dbDatabase) { if ([IO.Path]::IsPathRooted($dbDatabase)) { $dbDatabase } else { Join-Path $target $dbDatabase } } else { Join-Path $target "database\database.sqlite" }
    $sourceLines = Get-Content -LiteralPath $sourceEnv
    $sourceDatabaseLine = $sourceLines | Where-Object { $_ -match '^DB_DATABASE=' } | Select-Object -First 1
    $sourceDatabase = if ($sourceDatabaseLine) { (([string]$sourceDatabaseLine) -replace '^DB_DATABASE=', '').Trim() } else { '' }
    $sourceDb = if ($sourceDatabase) { if ([IO.Path]::IsPathRooted($sourceDatabase)) { $sourceDatabase } else { Join-Path $SourceProject $sourceDatabase } } else { Join-Path $SourceProject "database\database.sqlite" }
    if ($PrepareVisualQa -and -not [string]::Equals((Normalize-DbPath $targetDb $target), $visualDbExpected, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Visual-QA preparation refused: target is not exactly database/visual-qa.sqlite inside the isolated worktree."
    }
    if ((-not (Test-Path -LiteralPath $targetDb)) -or ((Get-Item -LiteralPath $targetDb).Length -eq 0)) {
        Status "Source SQLite database" (Test-Path -LiteralPath $sourceDb) $sourceDb
        New-Item -ItemType Directory -Force -Path (Split-Path -Parent $targetDb) | Out-Null
        Copy-Item -LiteralPath $sourceDb -Destination $targetDb
        Write-Output "[PASS] Copied local SQLite database (database remains outside Git)."
    } else { Write-Output "[PASS] Target SQLite database already exists; left unchanged." }
    Status "Target SQLite database" ((Test-Path -LiteralPath $targetDb) -and ((Get-Item -LiteralPath $targetDb).Length -gt 0)) $targetDb
} elseif ($dbConnection) {
    Write-Output "[PASS] External database configuration detected; no database file copied."
}

$php = Get-Command "C:\php\php84\php.exe" -ErrorAction SilentlyContinue
Status "PHP 8.4 executable" ([bool]$php)
if (-not (Test-Path (Join-Path $target "vendor\autoload.php"))) {
    Push-Location $target
    try { composer install --no-interaction --prefer-dist } finally { Pop-Location }
}
Status "Composer dependencies" (Test-Path (Join-Path $target "vendor\autoload.php"))
if (-not (Test-Path (Join-Path $target "node_modules"))) {
    Push-Location $target
    try { npm.cmd install } finally { Pop-Location }
}
Status "Node dependencies" (Test-Path (Join-Path $target "node_modules"))

Push-Location $target
try {
    & "C:\php\php84\php.exe" artisan config:clear | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "Laravel config cache could not be cleared before database safety checks." }
    if ($PrepareVisualQa) {
        $visualDb = Join-Path $target "database\visual-qa.sqlite"
        $createdVisualDb = -not (Test-Path -LiteralPath $visualDb)
        if ($createdVisualDb) { New-Item -ItemType File -Path $visualDb | Out-Null }
        $resolvedVisualDb = (Resolve-Path -LiteralPath $visualDb).Path
        if (-not [string]::Equals($resolvedVisualDb, $visualDbExpected, [StringComparison]::OrdinalIgnoreCase)) {
            throw "Visual-QA preparation refused: resolved DB target differs from the disposable worktree database."
        }
        Assert-VisualQaConfig $resolvedVisualDb
        & "C:\php\php84\php.exe" artisan migrate --force | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "Visual-QA migrations failed." }
        if ($createdVisualDb) {
            & "C:\php\php84\php.exe" artisan db:seed --force | Out-Host
            if ($LASTEXITCODE -ne 0) { throw "Visual-QA seeding failed." }
        } else { Write-Output "[PASS] Existing Visual-QA catalog preserved; seeder skipped." }
        $fixture = Join-Path $target "storage\framework\qa-fixture.php"
        @'
<?php
require __DIR__.'/../../vendor/autoload.php';
$app = require __DIR__.'/../../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
 $expected=realpath(getenv('SPARKLAND_EXPECTED_VISUAL_QA_DB'));
 $configured=realpath(config('database.connections.sqlite.database'));
 if(config('database.default')!=='sqlite' || !$expected || $configured!==$expected) { throw new RuntimeException('Refusing Visual-QA inventory mutation outside database/visual-qa.sqlite.'); }
$location = App\Models\InventoryLocation::firstOrCreate(['code'=>'VISUAL-QA'], ['name'=>'Visual QA','type'=>'qa','is_active'=>true]);
App\Models\Sku::query()->where('status', App\Models\Sku::STATUS_ACTIVE)->get()->each(fn (App\Models\Sku $sku) => App\Models\InventoryLevel::updateOrCreate(['sku_id'=>$sku->id,'inventory_location_id'=>$location->id], ['on_hand'=>10,'reserved'=>0,'reorder_level'=>0]));
echo "Visual-QA inventory prepared.", PHP_EOL;
'@ | Set-Content -LiteralPath $fixture
        $previousExpectedDb = $env:SPARKLAND_EXPECTED_VISUAL_QA_DB
        $env:SPARKLAND_EXPECTED_VISUAL_QA_DB = $resolvedVisualDb
        try {
            & "C:\php\php84\php.exe" $fixture | Out-Host
            if ($LASTEXITCODE -ne 0) { throw "Visual-QA inventory preparation failed." }
        } finally {
            if ($null -eq $previousExpectedDb) { Remove-Item Env:\SPARKLAND_EXPECTED_VISUAL_QA_DB -ErrorAction SilentlyContinue }
            else { $env:SPARKLAND_EXPECTED_VISUAL_QA_DB = $previousExpectedDb }
        }
        Remove-Item -LiteralPath $fixture -Force
    }
    & "C:\php\php84\php.exe" artisan cache:clear | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "Laravel cache could not be cleared." }
} finally { Pop-Location }
Status "Laravel caches" $true
if ($PrepareVisualQa) {
    Write-Output "Bootstrap complete. Visual-QA migrations and any first-run seed/inventory preparation were limited to database/visual-qa.sqlite. No database reset command was run."
} else {
    Write-Output "Bootstrap complete. No migrations or database seeding were run."
}
