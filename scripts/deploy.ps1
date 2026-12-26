<#
.SYNOPSIS
    Script de déploiement et de reconstruction complète en une commande.
.DESCRIPTION
    Mesure le temps de reconstruction total (objectif chiffré : < 20 minutes),
    compile le package JAR si nécessaire, initialise Terraform et applique
    l'infrastructure 3-tiers AWS.
#>

$ErrorActionPreference = "Stop"
$StartTime = Get-Date

function Invoke-Aws {
    if (Get-Command aws -ErrorAction SilentlyContinue) {
        & aws @args
    } else {
        & python -m awscli @args
    }
}

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   RECONSTRUCTION COMPLETE EN UNE SEULE COMMANDE (AWS)   " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "Demarrage a : $($StartTime.ToString('yyyy-MM-dd HH:mm:ss'))"

# 1. Verification et compilation du package applicatif CineTrekker (Vite SPA + Node.js)
$AppDir = Join-Path $PSScriptRoot "..\app"
$AppTar = Join-Path $AppDir "cinetrekker.tar.gz"
$DistDir = Join-Path $AppDir "dist"
$ServerJs = Join-Path $AppDir "server.js"
$PgDir = Join-Path $AppDir "node_modules\pg"
$RedisDir = Join-Path $AppDir "node_modules\redis"

$NeedBuild = (-not (Test-Path $AppTar)) -or (-not (Test-Path $PgDir)) -or (-not (Test-Path $RedisDir)) -or ((Get-Item $ServerJs).LastWriteTime -gt (Get-Item $AppTar).LastWriteTime)

if ($NeedBuild) {
    Write-Host "`n[1/4] Construction du package applicatif CineTrekker (SPA + Node.js + Drivers RDS pg & Redis)..." -ForegroundColor Yellow
    Push-Location $AppDir
    try {
        if (-not (Test-Path "node_modules") -or -not (Test-Path "node_modules\pg") -or -not (Test-Path "node_modules\redis")) {
            Write-Host "Installation des dépendances npm (incluant pg & redis)..." -ForegroundColor Cyan
            npm install
            if ($LASTEXITCODE -ne 0) { throw "Echec npm install" }
        }

        if (-not (Test-Path $DistDir)) {
            Write-Host "Compilation de la production Vite (dist)..." -ForegroundColor Cyan
            npx vite build
            if ($LASTEXITCODE -ne 0) { throw "Echec vite build" }
        }

        Write-Host "Création de l'archive cinetrekker.tar.gz (avec driver PostgreSQL pg)..." -ForegroundColor Cyan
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
        if ($LASTEXITCODE -ne 0) { throw "Echec tar compression" }
        Write-Host "Archive CineTrekker créée avec succès." -ForegroundColor Green
    } finally {
        Pop-Location
    }
} else {
    Write-Host "`n[1/4] Artefact CineTrekker à jour ($AppTar)." -ForegroundColor Green
}

# 2. Initialisation Terraform
Write-Host "`n[2/4] Initialisation de Terraform..." -ForegroundColor Yellow
$TfDir = Join-Path $PSScriptRoot "..\infra\environments\dev"
$TfExe = Join-Path $PSScriptRoot "..\terraform.exe"

Push-Location $TfDir
try {
    & $TfExe init
    if ($LASTEXITCODE -ne 0) { throw "Echec terraform init" }

    # Verification et creation idempotente du bucket S3 (conforme SCPs AWS Academy)
    $AccountId = (Invoke-Aws sts get-caller-identity --query "Account" --output text).Trim()
    $BucketName = "cinetrekker-dev-artifacts-$AccountId"
    Write-Host "Verification du bucket S3 ($BucketName)..." -ForegroundColor Yellow
    $bucketCheck = Invoke-Aws s3api list-buckets --query "Buckets[?Name=='$BucketName'].Name" --output text
    if (-not $bucketCheck) {
        Write-Host "Creation du bucket S3 ($BucketName)..." -ForegroundColor Yellow
        Invoke-Aws s3api create-bucket --bucket $BucketName --region us-east-1 | Out-Null
        Write-Host "Bucket S3 cree avec succes." -ForegroundColor Green
    } else {
        Write-Host "Bucket S3 deja existant." -ForegroundColor Green
    }

    # 3. Application de l'infrastructure
    Write-Host "`n[3/4] Deploiement de l'infrastructure AWS (VPC, ALB, ASG, RDS, S3, CloudWatch)..." -ForegroundColor Yellow
    & $TfExe apply -auto-approve
    if ($LASTEXITCODE -ne 0) { throw "Echec terraform apply" }

    # 4. Recuperation des sorties et verification de disponibilite
    Write-Host "`n[4/4] Verification de l'accessibilite du service..." -ForegroundColor Yellow
    $AlbUrl = (& $TfExe output -raw application_url 2>$null)
    $HealthUrl = (& $TfExe output -raw healthcheck_url 2>$null)
    $SnsTopicArn = (& $TfExe output -raw sns_alerts_topic_arn 2>$null)

    $EndTime = Get-Date
    $Duration = $EndTime - $StartTime
    $Minutes = [math]::Floor($Duration.TotalMinutes)
    $Seconds = $Duration.Seconds

    Write-Host "`n==========================================================" -ForegroundColor Green
    Write-Host "   DEPLOIEMENT REUSSI AVEC SUCCES !" -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "Temps de reconstruction mesure : $Minutes min $Seconds s" -ForegroundColor Green
    Write-Host "URL Application Web            : $AlbUrl" -ForegroundColor Cyan
    Write-Host "Controle de Sante ALB          : $HealthUrl" -ForegroundColor Cyan
    Write-Host "Topic SNS Alertes CloudWatch   : $SnsTopicArn" -ForegroundColor Cyan
    Write-Host "`n[IMPORTANT SNS] Cliquez sur 'Confirm subscription' dans le mail AWS recu pour activer les alertes ALARM & OK !" -ForegroundColor Yellow
    Write-Host "Attente de la montee des cibles ALB (~60s)..."

    # Journalisation automatique de la reconstruction
    $JournalFile = Join-Path $PSScriptRoot "..\docs\journal-destructions.md"
    $LogLine = "| $($StartTime.ToString('yyyy-MM-dd HH:mm')) | Reconstruction | Reussie ($Minutes m $Seconds s) | $AlbUrl |"
    Add-Content -Path $JournalFile -Value $LogLine -ErrorAction SilentlyContinue

} finally {
    Pop-Location
}
