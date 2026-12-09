<#
.SYNOPSIS
    Demonstration L5 : Verification RDS Prive, Sauvegardes Automatisees & Restauration par Snapshot.
.DESCRIPTION
    1. Affiche la configuration RDS actuelle (sous-reseau prive, PubliclyAccessible=False, BackupRetentionPeriod).
    2. Liste les sauvegardes automatisees et snapshots existants.
    3. Cree un snapshot manuel de demonstration et attend sa disponibilite.
    4. Restaure une nouvelle instance RDS depuis ce snapshot dans le meme sous-reseau prive.
    5. Propose le nettoyage immediat de l'instance de test restauree pour preserver le budget AWS Academy.
#>

$ErrorActionPreference = "Stop"
$Region = "us-east-1"
$DbId = "cinetrekker-dev-postgres-db"
$Timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$SnapshotId = "demo-backup-$Timestamp"
$RestoredDbId = "cinetrekker-dev-postgres-restored"

function Invoke-Aws {
    if (Get-Command aws -ErrorAction SilentlyContinue) {
        & aws @args
    } else {
        & python -m awscli @args
    }
}

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "   DEMO L5 : RDS PRIVE, BACKUPS & RESTAURATION SNAPSHOT   " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Verification de la segmentation reseau et des sauvegardes automatisees
Write-Host "`n[1/5] Verification de l'instance RDS ($DbId)..." -ForegroundColor Yellow
Invoke-Aws rds describe-db-instances --db-instance-identifier $DbId --region $Region `
    --query "DBInstances[0].{ID:DBInstanceIdentifier,Status:DBInstanceStatus,PubliclyAccessible:PubliclyAccessible,StorageEncrypted:StorageEncrypted,BackupRetentionDays:BackupRetentionPeriod,BackupWindow:PreferredBackupWindow,MultiAZ:MultiAZ,SubnetGroup:DBSubnetGroup.DBSubnetGroupName}" `
    --output table

# 2. Liste des snapshots automatiques et manuels existants
Write-Host "`n[2/5] Liste des sauvegardes / snapshots disponibles..." -ForegroundColor Yellow
Invoke-Aws rds describe-db-snapshots --db-instance-identifier $DbId --region $Region `
    --query "DBSnapshots[*].{SnapshotId:DBSnapshotIdentifier,Type:SnapshotType,Status:Status,Created:SnapshotCreateTime}" `
    --output table

# 3. Creation d'un snapshot manuel en direct
Write-Host "`n[3/5] Creation du snapshot manuel '$SnapshotId'..." -ForegroundColor Yellow
Invoke-Aws rds create-db-snapshot --db-instance-identifier $DbId --db-snapshot-identifier $SnapshotId --region $Region --output table
Write-Host "Attente de la disponibilite du snapshot (environ 1 a 3 minutes)..." -ForegroundColor Cyan
Invoke-Aws rds wait db-snapshot-available --db-snapshot-identifier $SnapshotId --region $Region
Write-Host "[OK] Snapshot '$SnapshotId' pret !" -ForegroundColor Green

# 4. Restauration d'une instance RDS depuis le snapshot
Write-Host "`n[4/5] Restauration d'une nouvelle instance '$RestoredDbId' depuis '$SnapshotId'..." -ForegroundColor Yellow
$SubnetGroup = (Invoke-Aws rds describe-db-instances --db-instance-identifier $DbId --region $Region --query "DBInstances[0].DBSubnetGroup.DBSubnetGroupName" --output text).Trim()
$SecGroup = (Invoke-Aws rds describe-db-instances --db-instance-identifier $DbId --region $Region --query "DBInstances[0].VpcSecurityGroups[0].VpcSecurityGroupId" --output text).Trim()

Invoke-Aws rds restore-db-instance-from-db-snapshot `
    --db-instance-identifier $RestoredDbId `
    --db-snapshot-identifier $SnapshotId `
    --db-instance-class db.t3.micro `
    --db-subnet-group-name $SubnetGroup `
    --vpc-security-group-ids $SecGroup `
    --no-publicly-accessible `
    --region $Region `
    --query "DBInstance.{ID:DBInstanceIdentifier,Status:DBInstanceStatus,PubliclyAccessible:PubliclyAccessible,SubnetGroup:DBSubnetGroup.DBSubnetGroupName}" `
    --output table

Write-Host "Attente de la disponibilite de l'instance restauree (environ 5 a 8 minutes)..." -ForegroundColor Cyan
Invoke-Aws rds wait db-instance-available --db-instance-identifier $RestoredDbId --region $Region
Write-Host "[OK] Instance restauree '$RestoredDbId' disponible et operationnelle !" -ForegroundColor Green

# 5. Nettoyage optionnel de l'instance de test pour preserver le budget
Write-Host "`n[5/5] Nettoyage de l'instance de test restauree" -ForegroundColor Yellow
$cleanup = Read-Host "Supprimer l'instance de test '$RestoredDbId' et le snapshot '$SnapshotId' maintenant ? [O/n]"
if ($cleanup -ne "n" -and $cleanup -ne "N") {
    Invoke-Aws rds delete-db-instance --db-instance-identifier $RestoredDbId --skip-final-snapshot --region $Region | Out-Null
    Write-Host "Suppression de '$RestoredDbId' lancee. Attente avant suppression du snapshot..." -ForegroundColor Cyan
    Invoke-Aws rds wait db-instance-deleted --db-instance-identifier $RestoredDbId --region $Region
    Invoke-Aws rds delete-db-snapshot --db-snapshot-identifier $SnapshotId --region $Region | Out-Null
    Write-Host "[OK] Nettoyage termine. Budget preserve !" -ForegroundColor Green
} else {
    Write-Host "[INFO] Ressources conservees pour inspection dans la console RDS." -ForegroundColor Cyan
}
