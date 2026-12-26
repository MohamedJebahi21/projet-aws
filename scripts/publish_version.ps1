<#
.SYNOPSIS
    Procédure scriptée de publication d'une nouvelle version sans interruption (Rolling Update).
.DESCRIPTION
    1. Recompile le code source avec Maven.
    2. Téléverse le nouveau JAR sur Amazon S3.
    3. Déclenche le renouvellement progressif des instances de l'Auto Scaling Group (Instance Refresh).
    4. Garantit la disponibilité continue du service grâce au seuil MinHealthyPercentage = 50%.
#>

$ErrorActionPreference = "Stop"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   PUBLICATION SANS INTERRUPTION (ROLLING REFRESH ASG)   " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$TfDir = Join-Path $PSScriptRoot "..\infra\environments\dev"
$TfExe = Join-Path $PSScriptRoot "..\terraform.exe"
$AppDir = Join-Path $PSScriptRoot "..\app"

# 1. Compilation de la nouvelle version CineTrekker
Write-Host "`n[1/3] Compilation du code applicatif CineTrekker..." -ForegroundColor Yellow
Push-Location $AppDir
try {
    if (-not (Test-Path "node_modules\pg")) {
        npm install
        if ($LASTEXITCODE -ne 0) { throw "Echec npm install." }
    }
    npx vite build
    if ($LASTEXITCODE -ne 0) { throw "Echec de la compilation Vite." }
    $TarItems = @(
        "dist", "server.js", "package.json",
        "node_modules/pg", "node_modules/pg-connection-string", "node_modules/pg-int8",
        "node_modules/pg-pool", "node_modules/pg-protocol", "node_modules/pg-types",
        "node_modules/pgpass", "node_modules/postgres-array", "node_modules/postgres-bytea",
        "node_modules/postgres-date", "node_modules/postgres-interval",
        "node_modules/split2", "node_modules/xtend",
        "node_modules/redis", "node_modules/@redis"
    )
    if (Test-Path ".env") { $TarItems += ".env" }
    tar -czf cinetrekker.tar.gz @TarItems
    if ($LASTEXITCODE -ne 0) { throw "Echec de la création de l'archive tar.gz." }
} finally {
    Pop-Location
}

# 2. Upload sur S3
Push-Location $TfDir
try {
    $Bucket = (& $TfExe output -raw s3_artifacts_bucket)
    $Asg = (python -m awscli autoscaling describe-auto-scaling-groups --query "AutoScalingGroups[?contains(AutoScalingGroupName, 'cinetrekker-dev')].AutoScalingGroupName" --output text)

    Write-Host "`n[2/3] Televersement de l'archive sur S3 (s3://$Bucket/app/cinetrekker.tar.gz)..." -ForegroundColor Yellow
    $TarPath = Join-Path $AppDir "cinetrekker.tar.gz"
    python -m awscli s3 cp $TarPath "s3://$Bucket/app/cinetrekker.tar.gz"

    # 3. Declenchement du Rolling Refresh sur l'ASG
    Write-Host "`n[3/3] Declenchement du Rolling Update sur l'Auto Scaling Group ($Asg)..." -ForegroundColor Yellow
    python -m awscli autoscaling start-instance-refresh `
        --auto-scaling-group-name $Asg `
        --preferences '{"MinHealthyPercentage": 50, "InstanceWarmup": 120}'

    Write-Host "`nDeploiement lance avec succes ! Les instances sont renouvelees une par une sans interruption." -ForegroundColor Green
} finally {
    Pop-Location
}
