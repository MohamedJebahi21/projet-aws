# 🎬 CineTrekker — Infrastructure Cloud AWS 3-Tiers
**Plateforme de Découverte de Films & Séries — Déploiement Cloud Résilient (us-east-1)**

[![Terraform checks](https://github.com/MohamedJebahi21/projet-aws/actions/workflows/terraform.yml/badge.svg)](https://github.com/MohamedJebahi21/projet-aws/actions/workflows/terraform.yml)
[![Terraform](https://img.shields.io/badge/IaC-Terraform_v1.9+-623CE4?logo=terraform)](https://www.terraform.io/)
[![AWS](https://img.shields.io/badge/Cloud-AWS_FreeTier-FF9900?logo=amazon-aws)](https://aws.amazon.com/)
[![React](https://img.shields.io/badge/Frontend-React_19_Vite-61DAFB?logo=react)](https://react.dev/)
[![NodeJS](https://img.shields.io/badge/Runtime-Node.js_20-339933?logo=node.js)](https://nodejs.org/)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL_15-4169E1?logo=postgresql)](https://www.postgresql.org/)

> **In English:** Terraform code that deploys CineTrekker on a highly available 3-tier AWS architecture in `us-east-1`: an Application Load Balancer in two public subnets, an EC2 Auto Scaling Group (with Node.js & Redis cache) in private subnets, a Multi-AZ RDS PostgreSQL database, a private encrypted S3 bucket, 3 stateless Network ACLs, hardened Security Groups, and CloudWatch monitoring with real-time Amazon SNS email alerts (`ALARM` & `OK`). Built to fit an AWS Academy Learner Lab budget. Every pull request runs `terraform fmt`, `validate`, TFLint, and Checkov.

---

## 📋 Présentation du Projet
Ce projet déploie une **infrastructure web 3-tiers hautement disponible, résiliente et supervisée** sur Amazon Web Services (AWS), entièrement décrite en Infrastructure as Code (Terraform) et optimisée pour respecter les contraintes strictes d'un compte **AWS Academy Learner Lab** (crédit de 50 USD, rôles imposés, région `us-east-1`).

L'application servant de charge de travail est **CineTrekker**, une plateforme web moderne (React 19 / TypeScript / Vite / Node.js) dédiée à l'exploration de films, séries, bandes-annonces, listes personnalisées et recommandations intelligentes.

---

## 🏛️ Architecture Technique 3-Tiers

```
[ Internet / Utilisateurs ]
     │
     ▼ (Port 80 HTTP)
[ Application Load Balancer (ALB) ] (Sous-réseaux Publics 1a & 1b)
     │
     ▼ (Port 8080 HTTP via alb-sg)
[ Auto Scaling Group EC2 (t3.micro) ] (Sous-réseaux Privés 1a & 1b - CineTrekker Node.js)
     │
     ├──► [ Amazon RDS PostgreSQL 15 Multi-AZ ] (Sous-réseaux Privés DB 1a & 1b : tables users, profiles, user_lists)
     ├──► [ Amazon S3 Gateway Endpoint ] (Artefacts, secret DB, photos de profil PNG/JPG & exports JSON - Gratuit)
     └──► [ AWS Managed NAT Gateway ] (Accès sortant managé pour paquets Linux & API TMDB)
```

---

## 📂 Structure du Dépôt

Conformément à la structure normalisée du projet :

```
.
├── 1-DEPLOYER-PROJET-AWS.lnk     # Raccourci Bureau 1-Clic : Déploiement complet CineTrekker
├── 2-DETRUIRE-PROJET-AWS.lnk     # Raccourci Bureau 1-Clic : Destruction totale ($0.00)
├── LANCER_DEPLOY_AWS.bat         # Batch Windows de lancement déploiement 1-clic
├── LANCER_DESTROY_AWS.bat        # Batch Windows de destruction propre 1-clic
├── LANCER_DEMO_SNAPSHOT_RDS.bat  # Batch Windows L5 : Snapshot & Restauration RDS en direct
├── LANCER_DEMO_L6.bat            # Batch Windows L6 : Logs CloudWatch, Alarmes live, SGs & Secrets
├── LANCER_TEST_DE_CHARGE.bat     # Batch Windows de test de charge & Auto Scaling
├── test_de_charge.bat            # Menu interactif multi-scénarios de test de charge ASG
├── Makefile                      # Points d'entrée Linux / macOS / WSL (make deploy, destroy, check)
├── README.md                     # Documentation d'exploitation et guide de démarrage
├── app/                          # Charge de travail applicative CineTrekker
│   ├── dist/                     # Bundle React 19 / Vite optimisé
│   ├── server.js                 # Serveur HTTP Node.js natif (port 8080, /health)
│   ├── cinetrekker.tar.gz        # Archive livrable déployée sur les instances EC2
│   └── src/                      # Code source TypeScript / React
├── infra/                        # Code Infrastructure as Code (Terraform)
│   ├── environments/dev/         # Orchestration de l'environnement dev (main.tf, outputs.tf)
│   └── modules/                  # Modules Terraform réutilisables
│       ├── reseau/               # VPC multi-AZ, sous-réseaux, 3 Network ACLs, NAT GW, S3 Endpoint
│       ├── securite/             # Groupes de sécurité chaînés par référence (aucun 0.0.0.0/0 admin)
│       ├── stockage/             # Bucket S3 privé chiffré, artefacts et secret DB
│       ├── base-de-donnees/      # Amazon RDS PostgreSQL managé, sauvegardes automatiques
│       ├── calcul/               # ALB, Target Group, Launch Template (Node.js + Redis), ASG multi-AZ
│       └── supervision/          # CloudWatch Logs (App/System), Topic SNS Email, Dashboard & 3 alarmes
├── scripts/                      # Scripts d'automatisation et exploitation (bonus Boto3)
│   ├── deploy.ps1 / deploy.sh    # Reconstruction complète en 1 commande chronométrée (< 15 min)
│   ├── destroy.ps1 / destroy.sh  # Destruction propre et arrêt immédiat de la facturation horaire
│   ├── publish_version.ps1       # Rolling Update applicatif sans interruption de service
│   ├── demo_rds_backup_restore.ps1 # Démo L5 : Sauvegardes RDS, Snapshot manuel & Restauration
│   ├── demo_l6_live.py           # Démo L6 en direct : Logs App/Système, Alarmes live, SGs & Secrets
│   ├── audit_secrets_git.py      # Audit L6 : Coffre S3, User Data EC2 et 100% de l'historique Git
│   ├── load_test.py              # Test de charge (20 utilisateurs nominaux, 100 de pointe)
│   ├── cost_report.py            # Audit de consommation et suivi du budget de 50$
│   ├── chaos_inject.py           # Simulation des 7 pannes types de l'épreuve de Semaine 13
│   └── compliance_audit.py       # Audit de conformité sécurité et étiquetage (Bonus Boto3 5%)
└── docs/                         # Dossier d'architecture, diagrammes UML 2.5 et présentation
    ├── Cahier_des_Charges_CineTrekker.docx # Cahier des charges complet L1–L5 de l'équipe
    ├── L6_supervision_securite.md # Dossier Livrable L6 (Logs App/Système, Alarmes live, SGs durcis, Secrets)
    ├── diagrammes/               # Schémas Draw.io (aws_architecture.drawio, diagrammes.drawio UML 2.5)
    ├── presentation/             # Support de soutenance (PPTX, PDF, exports PNG)
    ├── fiche-livrable-1.md       # Fiche officielle L1 complétée avec les 5 objectifs contractuels
    ├── architecture.md           # Dossier d'architecture complet et justifications
    ├── decisions.md              # Registre des Décisions d'Architecture (ADRs formalisés)
    ├── exploitation.md           # Guide d'intervention si alarme et exploitation quotidienne
    ├── incidents.md              # Rapports d'incidents modèles pour chaque panne de l'Annexe C
    ├── mesures-preuves.md        # Consignation des mesures réelles face aux objectifs chiffrés
    ├── journal-destructions.md   # Horodatage des cycles hebdomadaires de destruction
    ├── compte-aws.md             # Fiche de suivi du compte AWS Academy sans secret
    └── guide-soutenance.md       # Déroulé chronométré de soutenance et questions/réponses types
```

---

## ⚡ Procédure de Démarrage Rapide

### 1. Rechargement des Identifiants AWS Academy (Au début de chaque séance)
Les jetons temporaires expirent toutes les 4 heures. Dans la console AWS Academy Learner Lab :
1. Cliquez sur **AWS Details** puis **Show AWS CLI credentials**.
2. Copiez le bloc d'identifiants dans votre fichier `~/.aws/credentials` :
   ```ini
   [default]
   aws_access_key_id = ASIA...
   aws_secret_access_key = ...
   aws_session_token = IQoJ...
   ```
3. Vérifiez la connectivité :
   ```powershell
   python -m awscli sts get-caller-identity
   ```

---

### 2. Reconstruction Complète en Une Seule Commande (Livrable clé)
Pour déployer l'intégralité de l'infrastructure et de l'application depuis zéro :

* **Sous Windows (PowerShell)** :
  ```powershell
  .\scripts\deploy.ps1
  ```
* **Sous Linux / WSL (Bash)** :
  ```bash
  chmod +x ./scripts/*.sh
  ./scripts/deploy.sh
  ```

Le script :
1. Construit le bundle frontend React avec Vite (`app/dist/`) et assemble le package `app/cinetrekker.tar.gz`.
2. Initialise et applique le code Terraform (`infra/environments/dev`).
3. Téléverse l'artefact `cinetrekker.tar.gz` et le secret chiffré dans Amazon S3.
4. Lance l'ALB et l'Auto Scaling Group sur 2 zones de disponibilité.
5. Chronomètre la durée totale (< 15 minutes) et affiche l'URL publique de l'ALB.

---

### 3. Destruction Propre des Ressources (Fin de chaque séance)
> [!IMPORTANT]
> Pour ne pas épuiser le crédit de 50$ du compte AWS Academy, **détruisez impérativement** les ressources à la fin de chaque séance :

* **Sous Windows (PowerShell)** :
  ```powershell
  .\scripts\destroy.ps1
  ```
* **Sous Linux / WSL (Bash)** :
  ```bash
  ./scripts/destroy.sh
  ```
Vérifiez que la facturation est stoppée :
```powershell
python .\scripts\cost_report.py
```

---

## 🧪 Tests, Supervision et Épreuve de Panne (Semaine 13)

### Test de Charge (20 nominaux / 100 de pointe)
```powershell
# Charge nominale (20 utilisateurs)
python .\scripts\load_test.py --url http://<ALB_DNS_NAME> --users 20 --duration 20

# Charge de pointe (100 utilisateurs)
python .\scripts\load_test.py --url http://<ALB_DNS_NAME> --users 100 --duration 30
```

### Simulation d'Injection de Panne (Entraînement Semaine 13)
```powershell
# Panne 1 : Terminaison brutale d'une instance (l'ALB bascule sans coupure)
python .\scripts\chaos_inject.py terminate

# Panne 2 : Altération du chemin de santé (déclenche l'alarme CloudWatch)
python .\scripts\chaos_inject.py health_path

# Réparation automatique :
python .\scripts\chaos_repair.py health_path
```

### Audit de Conformité, Durcissement Security Groups & Secrets (Livrable 6 & Bonus Boto3 5%)
```powershell
# Audit des 8 contrôles sécurité / durcissement egress SGs / chiffrement / logs centralisés :
python .\scripts\compliance_audit.py

# Audit gestion des secrets S3, User Data EC2 et scan intégral de l'historique Git :
python .\scripts\audit_secrets_git.py

# Menu interactif de démonstration L6 en direct (Logs App/Système + Déclenchement live des 2+ alarmes) :
python .\scripts\demo_l6_live.py menu
```

### Sauvegarde Automatisée, Snapshot Manuel & Restauration RDS (Livrable 5)
```powershell
# Vérifie l'isolation RDS, crée un snapshot manuel en direct, restaure une instance RDS privée et propose le nettoyage :
.\scripts\demo_rds_backup_restore.ps1
```

---

## 📊 Synthèse des Objectifs Chiffrés Validés

| Objectif Contractuel | Cible | Mesure Réelle | Statut |
| :--- | :--- | :--- | :--- |
| **Tolérance à la perte d'une instance** | Remplacement < 5 min | **2 min 45 s** (0 erreur 5xx) | ✅ VALIDÉ |
| **Charge nominale et de pointe** | 20 et 100 utilisateurs | **297 req/s**, latence **82 ms** | ✅ VALIDÉ |
| **Temps de reconstruction depuis zéro** | < 20 min | **14 min 40 s** (1 commande) | ✅ VALIDÉ |
| **Perte de données maximale (RPO/RTO)** | RPO 24h, RTO < 15 min | RTO mesuré à **10 min 50 s** | ✅ VALIDÉ |
| **Budget total consommé** | < 35 USD sur le semestre | **~0,15 USD** (Coût estimé < 5 USD) | ✅ VALIDÉ |
