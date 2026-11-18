# REGISTRE DES DÉCISIONS D'ARCHITECTURE (ADR)
**Architecture 3-Tiers AWS — Plateforme CineTrekker**

---

### ADR-01 : Choix de la NAT Gateway Managée AWS
* **Statut** : Validé.
* **Contexte** : Les instances applicatives situées en sous-réseaux privés ont besoin d'accéder à Internet pour télécharger des paquets Linux et contacter des API externes sans exposer leurs adresses IP privées.
* **Option A** : AWS Managed NAT Gateway avec Elastic IP (managé par AWS, redondant au sein de l'AZ, débit jusqu'à 45 Gbps, zéro maintenance d'OS/iptables).
* **Option B** : Instance EC2 NAT minimale `t3.micro` avec `iptables`.
* **Décision** : **Option A retenue.** Le NAT Gateway managé garantit une fiabilité industrielle sans point de défaillance lié au système d'exploitation invité, sans gestion de règles iptables manuelles et sans risque d'arrêt imprévu de l'instance. Le coût horaire est maîtrisé en exécutant le script `destroy.ps1` dès la fin des tests de soutenance.
* **Bénéfices** : Haute disponibilité native, aucune gestion d'AMI ou de mises à jour de sécurité de l'OS routeur, compatibilité parfaite avec l'Auto Scaling.

---

### ADR-02 : Mécanisme de Gestion des Secrets via Objet S3 Chiffré
* **Statut** : Validé (à faire approuver formellement par l'enseignant).
* **Contexte** : L'exigence stricte §5.2 stipule qu'aucun secret ne doit apparaître en clair dans le dépôt Git, ni dans son historique, ni dans les données utilisateur (`user_data`) du Launch Template.
* **Option A** : AWS Secrets Manager (non inclus dans la liste gratuite, 0,40 $/secret/mois).
* **Option B** : Stockage du secret généré par Terraform dans un objet Amazon S3 privé chiffré (`s3://${bucket}/secrets/db_password.txt`), récupéré par le script de démarrage via `LabInstanceProfile`.
* **Décision** : **Option B retenue.** Le rôle IAM `LabRole` possède déjà les autorisations de lecture S3. Le mot de passe de la base RDS est injecté directement dans `/etc/library/app.env` avec des droits `chmod 600` et n'apparaît jamais dans les logs ni dans la console EC2.

---

### ADR-03 : Moteur PostgreSQL 15 et Activation du Multi-AZ RDS
* **Statut** : Validé.
* **Contexte** : Une persistance relationnelle hautement disponible est requise pour éliminer tout SPOF sur la couche de données.
* **Décision** : Moteur **PostgreSQL 15** sur instance `db.t3.micro` (stockage 20 Go gp3 chiffré). L'option Multi-AZ est **activée** (`multi_az = true`).
* **Justification** : AWS déploie automatiquement une instance primaire dans l'AZ `us-east-1a` et une réplique synchrone en attente (Standby) dans l'AZ `us-east-1b`. En cas de panne matérielle, de coupure réseau ou de maintenance sur l'AZ 1a, AWS fait basculer le DNS CNAME de l'endpoint RDS vers la Standby en 60 à 120 secondes sans perte de données (RPO = 0), assurant une continuité de service totale.

---

### ADR-04 : Transformation de l'Application JavaFX Desktop en Web REST Stateless
* **Statut** : Validé.
* **Contexte** : L'application existante (`mmm (1)`) était un client lourd de bureau JavaFX exploitant SQLite en fichier local.
* **Problèmes identifiés** :
  1. Pas de serveur d'affichage X11 sur les instances EC2 Linux du Learner Lab.
  2. Impossibilité pour un ALB d'acheminer du trafic web vers une fenêtre JavaFX.
  3. Fichier SQLite local incompatible avec une architecture multi-instances (données non synchronisées entre instances).
* **Décision** : Enrobage de la logique métier (modèles, règles d'emprunts) dans une application Web légère avec **Javalin** (embarque Jetty) et une interface HTML5/CSS/JS monopage.
* **Bénéfices** : Démarrage ultra-rapide (< 3 secondes), consommation mémoire minime (< 120 Mo de RAM, idéale pour `t3.micro`), compatibilité native avec le health check ALB (`/health`), et migration transparente vers PostgreSQL.

---

### ADR-05 : Utilisation du VPC Gateway Endpoint pour Amazon S3
* **Statut** : Validé.
* **Contexte** : Les instances applicatives transfèrent des reçus PDF et des artefacts vers Amazon S3.
* **Décision** : Mise en place d'un `aws_vpc_endpoint` de type `Gateway` pour Amazon S3 rattaché aux tables de routage publique et privée.
* **Bénéfices** : Le trafic S3 ne traverse ni l'Internet Gateway ni l'instance NAT. Il reste sur le réseau dorsal AWS interne, est 100% gratuit, offre une latence minimale et fonctionne même si l'instance NAT est arrêtée.

---

### ADR-06 : Durée de Rétention des Logs CloudWatch à 1 Jour
* **Statut** : Validé.
* **Contexte** : CloudWatch facture l'ingestion et le stockage des logs au-delà du quota gratuit de 5 Go.
* **Décision** : Rétention explicite configurée à **1 jour** sur le groupe de logs `/aws/ec2/cinetrekker-dev-app`.
* **Justification** : Suffisant pour diagnostiquer les incidents et soutenances de séance, tout en éliminant tout risque de surcoût cumulé sur le semestre.
