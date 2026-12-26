# LIVRABLE 6 : SUPERVISION CENTRALISÉE, ALARMES EN DIRECT, DURCISSEMENT RÉSEAU & GESTION DES SECRETS
**Projet de Déploiement d'Infrastructure AWS 3-Tiers — Plateforme CineTrekker (ING-4-CIM)**  
*Établissement : TEK-UP — Enseignant responsable : Hamdi Chebbi*

---

## 1. Journalisation Centralisée dans CloudWatch Logs (Applicatifs & Système)

Afin de respecter l'exigence d'observabilité sans accès SSH (§5.3), l'agent officiel **`amazon-cloudwatch-agent`** est provisionné automatiquement par le `user_data` du Launch Template ([calcul/main.tf](file:///c:/Users/user/Desktop/projet%20aws/infra/modules/calcul/main.tf)) sur chaque instance EC2 de l'Auto Scaling Group (`us-east-1a` et `us-east-1b`), avec un intervalle de vidage rapide (`force_flush_interval = 5s`).

Les journaux sont séparés en **deux groupes CloudWatch Logs distincts** créés par Terraform ([supervision/main.tf](file:///c:/Users/user/Desktop/projet%20aws/infra/modules/supervision/main.tf)) avec une **rétention stricte de 1 jour** (`retention_in_days = 1`) pour maîtriser le budget de 50 USD :

| Catégorie | Groupe CloudWatch Logs | Fichiers Sources sur EC2 | Flux (`Log Streams`) | Contenu Remonté |
| :--- | :--- | :--- | :--- | :--- |
| **Journaux Applicatifs** | `/aws/ec2/cinetrekker-dev-app` | `/var/log/cinetrekker/app.log` (via `systemd` `cinetrekker.service`) | `{instance_id}/cinetrekker-app` | Démarrage Node.js, connexion et requêtes SQL RDS PostgreSQL (`[RDS PostgreSQL]`), requêtes API HTTP horodatées avec latence et zone (`[APP-HTTP]`), inscriptions/connexions, uploads d'avatars S3 (`[S3 Avatar Sync]`) et état `/health`. |
| **Journaux Système** | `/aws/ec2/cinetrekker-dev-system` | `/var/log/messages` (`rsyslog`), `/var/log/user-data.log`, `/var/log/dnf.log` | `{instance_id}/system-messages`<br>`{instance_id}/user-data`<br>`{instance_id}/dnf-packages` | Événements noyau et démons `systemd` Linux (`rsyslog`), trace complète d'initialisation Cloud-Init / User Data, installations et mises à jour de sécurité `dnf`. |

Ces deux groupes de journaux sont également intégrés directement sous forme de **widgets Logs en direct** au bas du tableau de bord unifié **`cinetrekker-dev-supervision-dashboard`**.

### Commande de démonstration en direct :
```powershell
python .\scripts\demo_l6_live.py logs
```

---

## 2. Alarmes CloudWatch Déclenchables en Direct & Notifications Email Amazon SNS

Trois alarmes métriques CloudWatch sont configurées avec une période d'évaluation rapide de **60 secondes** (`evaluation_periods = 1`, `period = 60`). Elles sont reliées à un topic **Amazon SNS** dédié (**`cinetrekker-dev-cloudwatch-alerts`**) sur les deux transitions d'état :
* **`alarm_actions`** : Envoi immédiat d'un email d'alerte (`ALARM: ...`) à toute l'équipe dès détection d'une anomalie ou d'une surcharge (en parallèle du Scale-Out ASG).
* **`ok_actions`** : Envoi automatique d'un email de rétablissement (`OK: ...`) dès que l'incident est résolu et que la métrique revient à la normale.

**Abonnés Email SNS configurés dans Terraform (`var.alert_emails`)** :
* `mohamed.jebahi21@gmail.com` (JEBAHI Mohamed)
* `lamerimohamed870@gmail.com` (LAAMERI Mohamed)
* `salmabenkahla40@gmail.com` (KAHLA Salma)
* `arijchaibi51@gmail.com` (CHAIBI Arij)
* `Mohidinemoha5@gmail.com` (KHARRAT Mouheddin)

*(Note : lors du premier déploiement, chaque membre confirme une fois le lien reçu dans le mail `AWS Notification - Subscription Confirmation`).*

Au repos, les 3 alarmes sont à l'état **`OK` (Vert)** et **au moins deux alarmes sont déclenchées en direct (`OK` -> `ALARM`)** en moins d'une minute pendant la présentation :

| Alarme CloudWatch | Métrique & Seuil | Actions Automatiques (`ALARM` & `OK`) | Protocole de Déclenchement en Direct (< 60 s) | Remise à l'État `OK` |
| :--- | :--- | :--- | :--- | :--- |
| **`cinetrekker-dev-alarm-unhealthy-hosts`** | `AWS/ApplicationELB` — `UnHealthyHostCount >= 1` (Max / 60s) | Notification Email SNS (`ALARM` + retour `OK`) sur défaillance cible `/health` | Exécuter `python .\scripts\demo_l6_live.py trigger_unhealthy` (altère le chemin de santé ALB vers `/erreur-panne-provoquee-404`). En ~45–60 s, l'alarme bascule en **`ALARM`** et envoie le mail SNS. | Exécuté automatiquement par le script (`python .\scripts\chaos_repair.py health_path` -> restaure `/health` + envoie le mail `OK`). |
| **`cinetrekker-dev-alarm-high-cpu`** | `AWS/EC2` — `CPUUtilization > 20 %` (Moyenne ASG / 60s, monitoring détaillé 1 min) | Politique ASG `cinetrekker-dev-scale-out` (`+1` instance EC2) **+ Email SNS** (`ALARM` & `OK`) | Exécuter `python .\scripts\load_test.py --users 55 --duration 75` (au repos CPU ~1 %, sous charge Node.js mono-thread sur `t3.micro` 2 vCPUs le CPU monte à 30–48 %). En ~60 s, l'alarme passe en **`ALARM`**, lance une 3e EC2 et notifie l'équipe par mail. | Retour automatique à **`OK`** ~60 s après la fin du tir de charge (+ mail `OK`). |
| **`cinetrekker-dev-alarm-high-traffic`** | `AWS/ApplicationELB` — `RequestCount > 250` req/min (Somme / 60s) | Politique ASG `cinetrekker-dev-scale-out` (`+1` instance EC2) **+ Email SNS** (`ALARM` & `OK`) | Déclenchée simultanément lors du test de charge (`> 2 000` req/min sur l'ALB) en ~60 s. | Retour automatique à **`OK`** dès l'arrêt du générateur de charge (+ mail `OK`). |

---

## 3. Durcissement des Groupes de Sécurité (Revue, Suppressions & Justifications)

Dans le cadre du Livrable L6, une revue exhaustive de toutes les règles entrantes (`Ingress`) et sortantes (`Egress`) du module [securite/main.tf](file:///c:/Users/user/Desktop/projet%20aws/infra/modules/securite/main.tf) a été menée pour éliminer toute ouverture superflue (aucune règle `egress 0.0.0.0/0 all traffic`, chaînage strict par ID de Security Group).

### 3.1 Ouvertures Inutiles Supprimées lors du Durcissement L6
1. **Suppression de `Egress TCP 80 -> 0.0.0.0/0` sur `app-sg`** : Les dépôts officiels Amazon Linux 2023 (`dnf`), les API AWS et l'API TMDB utilisent tous HTTPS (`TCP 443`). Autoriser HTTP `80` en clair vers tout Internet (`0.0.0.0/0`) exposait inutilement les instances à des flux non chiffrés. Le port `TCP 80` a été **restreint uniquement à `169.254.169.254/32`** (service local AWS EC2 IMDSv2 indispensable au rôle IAM `LabInstanceProfile`).
2. **Suppression de `Egress UDP/TCP 53 -> 0.0.0.0/0` sur `app-sg`** : L'ouverture DNS vers tout Internet permettait théoriquement du *DNS tunneling* vers un serveur externe. Les flux DNS (`UDP 53` et `TCP 53`) ont été **restreints exclusivement au résolveur DNS interne du VPC AWS** (`10.0.0.2/32` et `169.254.169.253/32`).
3. **Maintien de `0 Egress` sur `rds-sg` et `Egress verrouillé` sur `alb-sg`** : Contrairement au comportement par défaut d'AWS (qui ouvre tout le trafic sortant `-1` vers `0.0.0.0/0`), Terraform gère chaque règle individuellement (`aws_security_group_rule`), laissant **zéro règle sortante** sur `rds-sg`.

### 3.2 Matrice Complète et Justification de Chaque Règle Restante

| Groupe de Sécurité | Sens | Protocole & Port | Source / Destination | Justification Métier & Sécurité |
| :--- | :---: | :---: | :--- | :--- |
| **`cinetrekker-dev-alb-sg`** | Ingress | `TCP 80` | `0.0.0.0/0` | Point d'entrée unique HTTP public exposant l'application web aux utilisateurs. |
| **`cinetrekker-dev-alb-sg`** | Egress | `TCP 8080` | **`app-sg`** (Réf. SG) | Acheminement exclusif des requêtes HTTP et des health checks `/health` vers les instances EC2 applicatives. |
| **`cinetrekker-dev-app-sg`** | Ingress | `TCP 8080` | **`alb-sg`** (Réf. SG) | Reçoit uniquement le trafic issu de l'ALB. **Aucun port SSH (22) ni RDP (3389) ouvert.** |
| **`cinetrekker-dev-app-sg`** | Egress | `TCP 5432` | **`rds-sg`** (Réf. SG) | Connexions SQL PostgreSQL chiffrées TLS vers l'instance RDS privée uniquement. |
| **`cinetrekker-dev-app-sg`** | Egress | `TCP 443` | `0.0.0.0/0` | Trafic HTTPS chiffré vers le S3 VPC Gateway Endpoint (artefacts, secrets, avatars), les API CloudWatch Logs/Metrics, SSM Session Manager et les miroirs HTTPS `dnf` AL2023. |
| **`cinetrekker-dev-app-sg`** | Egress | `UDP 53` & `TCP 53` | `10.0.0.2/32`, `169.254.169.253/32` | Résolution DNS interne AWS VPC (endpoint RDS privé, endpoints S3/CloudWatch) sans exposition DNS externe. |
| **`cinetrekker-dev-app-sg`** | Egress | `TCP 80` | `169.254.169.254/32` | Accès lien-local strict au service de métadonnées EC2 **IMDSv2** (jetons IAM `LabInstanceProfile` et découverte d'AZ). |
| **`cinetrekker-dev-rds-sg`** | Ingress | `TCP 5432` | **`app-sg`** (Réf. SG) | Autorise exclusivement le pool PostgreSQL des serveurs Node.js applicatifs. |
| **`cinetrekker-dev-rds-sg`** | Egress | *(Aucune)* | *(Aucune)* | **Zéro flux sortant** : la base de données ne peut initier aucune connexion réseau. |

### Commande de vérification automatisée :
```powershell
python .\scripts\compliance_audit.py
```

---

## 4. Gestion des Secrets & Vérification de l'Historique Git

### 4.1 Mécanisme Retenu (Conforme AWS Academy Free Tier)
AWS Secrets Manager étant facturé hors Free Tier (0,40 USD/secret/mois) et la création de politiques IAM dédiées étant bloquée dans le Learner Lab, le projet met en œuvre un **coffre S3 privé chiffré couplé au profil IAM `LabInstanceProfile`** :

1. **Génération sans intervention humaine** : Lors du `terraform apply`, la ressource `random_password.db_password` ([base-de-donnees/main.tf](file:///c:/Users/user/Desktop/projet%20aws/infra/modules/base-de-donnees/main.tf)) génère aléatoirement un mot de passe fort de 16 caractères.
2. **Stockage chiffré au repos** : Terraform dépose ce secret directement dans `s3://cinetrekker-dev-artifacts-<ACCOUNT_ID>/secrets/db_password.txt` avec chiffrement serveur **`AES256` (SSE-S3)** et **`aws_s3_bucket_public_access_block`** intégralement activé ([stockage/main.tf](file:///c:/Users/user/Desktop/projet%20aws/infra/modules/stockage/main.tf)).
3. **Injection dynamique hors User Data** : Le script `user_data` du Launch Template **ne contient pas le mot de passe** ; au démarrage, l'instance EC2 s'authentifie via IMDSv2 (`LabInstanceProfile`) et exécute en mémoire via le S3 VPC Gateway Endpoint privé :
   ```bash
   DB_SECRET_VAL=$(aws s3 cp s3://${bucket_name}/secrets/db_password.txt -)
   ```
   puis écrit `/etc/cinetrekker/app.env` protégé par **`chmod 600`** (lisible uniquement par `ec2-user` / `systemd`).

### 4.2 Preuve Automatisée d'Absence de Secret dans Git et sur AWS
Le script [audit_secrets_git.py](file:///c:/Users/user/Desktop/projet%20aws/scripts/audit_secrets_git.py) inspecte :
1. Les règles d'exclusion de [.gitignore](file:///c:/Users/user/Desktop/projet%20aws/.gitignore) (`*credentials*`, `*secret*`, `*.pem`, `*.env`, `*.tfstate*`, `*.tfvars`).
2. L'intégralité des fichiers présents dans le répertoire de travail.
3. **100 % des commits et diffs de l'historique Git (`git rev-list --all`)** à la recherche de clés AWS (`AKIA...`, `ASIA...`), `aws_secret_access_key`, `aws_session_token`, clés privées PEM, mots de passe ou jetons JWT codés en dur.
4. En direct sur AWS via Boto3 : le chiffrement `AES256` de `secrets/db_password.txt` et le décodage Base64 du `UserData` du Launch Template EC2 pour prouver que la valeur du mot de passe RDS n'y figure jamais en clair.

```powershell
python .\scripts\audit_secrets_git.py
```
