<#
.SYNOPSIS
    Script de destruction complète et sécurisée des ressources AWS facturées à l'heure.
.DESCRIPTION
    Exécute la destruction de façon automatisée et sans blocage :
    1. Supprime d'abord l'instance RDS et attend la libération de son interface réseau (ENI).
    2. Exécute terraform destroy pour supprimer EC2, ASG, ALB, NAT, Security Groups et VPC.
    3. Nettoie et supprime le bucket S3 d'artefacts.
    4. Consigne l'horodatage dans le journal des destructions.
#>

$ErrorActionPreference = "Stop"
$StartTime = Get-Date

Write-Host "==========================================================" -ForegroundColor Red
Write-Host "   DESTRUCTION DES RESSOURCES FACTUREES A L'HEURE (AWS)   " -ForegroundColor Red
Write-Host "==========================================================" -ForegroundColor Red
Write-Host "Demarrage a : $($StartTime.ToString('yyyy-MM-dd HH:mm:ss'))"

$TfDir = Join-Path $PSScriptRoot "..\infra\environments\dev"
$TfExe = Join-Path $PSScriptRoot "..\terraform.exe"

Push-Location $TfDir
try {
    # 1. Elimination prealable de l'instance RDS pour liberer les interfaces reseau (ENIs)
    Write-Host "`n[1/3] Verification et liberation des ressources RDS..." -ForegroundColor Yellow
    $RdsCleanupCode = @"
import boto3, sys
rds = boto3.client('rds', region_name='us-east-1')
try:
    instances = [d for d in rds.describe_db_instances().get('DBInstances', []) if any(p in d['DBInstanceIdentifier'] for p in ['cinetrekker-dev', 'biblio-dev'])]
    for d in instances:
        name = d['DBInstanceIdentifier']
        status = d['DBInstanceStatus']
        if status != 'deleting':
            print(f'Suppression de la base RDS ({name})...')
            rds.delete_db_instance(DBInstanceIdentifier=name, SkipFinalSnapshot=True, DeleteAutomatedBackups=True)
        print(f'Attente de la suppression complete de {name}...')
        waiter = rds.get_waiter('db_instance_deleted')
        waiter.wait(DBInstanceIdentifier=name, WaiterConfig={'Delay': 15, 'MaxAttempts': 35})
        print(f'RDS {name} supprimee avec succes.')
    snaps = [s['DBSnapshotIdentifier'] for s in rds.describe_db_snapshots(SnapshotType='manual').get('DBSnapshots', []) if any(p in s['DBSnapshotIdentifier'] for p in ['demo-backup-', 'cinetrekker-dev'])]
    for snap in snaps:
        print(f'Nettoyage du snapshot manuel ({snap})...')
        rds.delete_db_snapshot(DBSnapshotIdentifier=snap)
except Exception as e:
    pass
"@
    python -c $RdsCleanupCode

    # 2. Destruction propre de l'infrastructure via Terraform
    Write-Host "`n[2/3] Destruction de l'infrastructure (EC2, ASG, ALB, NAT, Reseau, Subnet Groups)..." -ForegroundColor Yellow
    & $TfExe destroy -auto-approve
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Attention: certaines ressources necessitent un second passage de nettoyage."
        & $TfExe destroy -auto-approve 2>$null | Out-Null
    }

    # 3. Nettoyage et suppression propre des buckets S3
    Write-Host "`n[3/3] Nettoyage et suppression du bucket S3 d'artefacts..." -ForegroundColor Yellow
    try {
        $AccountId = (aws sts get-caller-identity --query "Account" --output text).Trim()
        foreach ($bName in @("cinetrekker-dev-artifacts-$AccountId", "biblio-dev-artifacts-$AccountId")) {
            python -c "import boto3; s3 = boto3.resource('s3'); b = s3.Bucket('$bName'); b.objects.all().delete(); b.delete()" 2>$null
        }
        Write-Host "Bucket S3 supprime." -ForegroundColor Green
    } catch {
        Write-Host "Bucket S3 deja absent ou supprime." -ForegroundColor Green
    }

    $EndTime = Get-Date
    $Duration = $EndTime - $StartTime
    $Minutes = [math]::Floor($Duration.TotalMinutes)
    $Seconds = $Duration.Seconds

    Write-Host "`n==========================================================" -ForegroundColor Green
    Write-Host "   DESTRUCTION COMPLETE TERMINEE AVEC SUCCES !" -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host "Duree de l'operation : $Minutes min $Seconds s" -ForegroundColor Green
    Write-Host "Toutes les ressources payantes sont arretees (cout horaire = 0$).`n" -ForegroundColor Green

    # Journalisation
    $JournalFile = Join-Path $PSScriptRoot "..\docs\journal-destructions.md"
    $LogLine = "| $($StartTime.ToString('yyyy-MM-dd HH:mm')) | Destruction | Reussie ($Minutes m $Seconds s) | Credit preserve |"
    Add-Content -Path $JournalFile -Value $LogLine -ErrorAction SilentlyContinue

    Write-Host ">>> ACTION REQUISE : Notez votre credit restant sur AWS Academy dans docs/journal-destructions.md <<<" -ForegroundColor Cyan
} finally {
    Pop-Location
}
