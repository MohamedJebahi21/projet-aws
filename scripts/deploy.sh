#!/usr/bin/env bash
# ========================================================
# Script Bash de déploiement et reconstruction chronométrée
# ========================================================
set -e

START_TIME=$(date +%s)
echo "=========================================================="
echo "   RECONSTRUCTION COMPLETE EN UNE SEULE COMMANDE (AWS)   "
echo "=========================================================="
echo "Démarrage : $(date)"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$SCRIPT_DIR/../app"
TF_DIR="$SCRIPT_DIR/../infra/environments/dev"

# 1. Compilation si archive absente ou server.js modifié
if [ ! -f "$APP_DIR/cinetrekker.tar.gz" ] || [ "$APP_DIR/server.js" -nt "$APP_DIR/cinetrekker.tar.gz" ]; then
    echo -e "\n[1/4] Compilation du package CineTrekker (SPA + Node.js + Driver RDS pg)..."
    (
      cd "$APP_DIR"
      if [ ! -d "node_modules/pg" ] || [ ! -d "node_modules/redis" ]; then npm install; fi
      npx vite build
      EXTRA_ENV=""
      if [ -f ".env" ]; then EXTRA_ENV=".env"; fi
      tar -czf cinetrekker.tar.gz dist server.js package.json $EXTRA_ENV \
        node_modules/pg node_modules/pg-connection-string node_modules/pg-int8 \
        node_modules/pg-pool node_modules/pg-protocol node_modules/pg-types \
        node_modules/pgpass node_modules/postgres-array node_modules/postgres-bytea \
        node_modules/postgres-date node_modules/postgres-interval \
        node_modules/split2 node_modules/xtend \
        node_modules/redis node_modules/@redis
    )
else
    echo -e "\n[1/4] Archive CineTrekker présente."
fi

# 2. Terraform Init & Apply
echo -e "\n[2/4] Initialisation Terraform..."
cd "$TF_DIR"
terraform init

# Vérification et création idempotente du bucket S3 (conforme SCPs AWS Academy)
ACCOUNT_ID=$(aws sts get-caller-identity --query "Account" --output text | tr -d '\r\n')
BUCKET_NAME="cinetrekker-dev-artifacts-${ACCOUNT_ID}"
if ! aws s3api head-bucket --bucket "$BUCKET_NAME" 2>/dev/null; then
    echo -e "\nPréparation du bucket S3 conforme AWS Academy ($BUCKET_NAME)..."
    aws s3api create-bucket --bucket "$BUCKET_NAME" --region us-east-1 >/dev/null
fi

echo -e "\n[3/4] Déploiement de l'infrastructure..."
terraform apply -auto-approve

# 3. Mesure du temps
END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))
MINUTES=$((DURATION / 60))
SECONDS=$((DURATION % 60))

APP_URL=$(terraform output -raw application_url 2>/dev/null || echo "N/A")
HEALTH_URL=$(terraform output -raw healthcheck_url 2>/dev/null || echo "N/A")
SNS_ARN=$(terraform output -raw sns_alerts_topic_arn 2>/dev/null || echo "N/A")

echo "=========================================================="
echo "   DÉPLOIEMENT TERMINÉ AVEC SUCCÈS !"
echo "=========================================================="
echo "Temps mesuré       : ${MINUTES}m ${SECONDS}s"
echo "URL Application    : $APP_URL"
echo "Contrôle de santé  : $HEALTH_URL"
echo "Topic SNS Alertes  : $SNS_ARN"
echo "[IMPORTANT SNS] Cliquez sur 'Confirm subscription' dans le mail AWS reçu pour activer les alertes ALARM & OK !"

# Journalisation
JOURNAL="$SCRIPT_DIR/../docs/journal-destructions.md"
if [ -f "$JOURNAL" ]; then
    echo "| $(date '+%Y-%m-%d %H:%M') | Reconstruction | Réussie (${MINUTES}m ${SECONDS}s) | $APP_URL |" >> "$JOURNAL"
fi
