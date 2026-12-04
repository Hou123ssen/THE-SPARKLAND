function Resolve-SparklandPerfRoutes([AllowNull()][string[]]$Routes) {
    $normalizedRoutes = if ($null -eq $Routes) { @() } else { @($Routes) }
    if ($normalizedRoutes.Count -eq 0) {
        throw 'At least one route must be selected from home, shop, collections, pdp, bag, checkout.'
    }

    $allowedRoutes = @('home', 'shop', 'collections', 'pdp', 'bag', 'checkout')
    $invalidRoutes = @($normalizedRoutes | Where-Object { [string]::IsNullOrWhiteSpace($_) -or $_ -notin $allowedRoutes })
    if ($invalidRoutes.Count -gt 0) {
        throw "Invalid route selection '$($invalidRoutes -join ', ')'. Routes must be selected from home, shop, collections, pdp, bag, checkout."
    }

    return [pscustomobject]@{ Routes = [string[]]$normalizedRoutes }
}
