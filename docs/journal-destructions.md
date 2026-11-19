# JOURNAL DES CYCLES DESTRUCTION / RECONSTRUCTION
**Suivi rigoureux de la maîtrise des coûts et de la reproductibilité**

Conformément à la règle d'exploitation du projet (§3.1), toute ressource facturée à l'heure (EC2, ALB, RDS, NAT) est détruite en fin de chaque séance de travail afin de garantir la survie du crédit de 50 USD jusqu'à la semaine 14.

---

## Tableau de Suivi Hebdomadaire

| Horodatage (Date & Heure) | Type d'Opération | Temps Mesuré | Crédit Restant (USD) | Statut & Observations |
| :--- | :--- | :--- | :--- | :--- |
| **2026-10-10 14:15** | Initialisation & Audit | — | **50,00 $** | Démarrage du projet, validation de l'environnement |
| **2026-10-10 14:35** | Validation IaC & Modules | — | **49,95 $** | Compilation du JAR et validation Terraform |
| **2026-10-10 14:45** | Déploiement Test 1 | 14m 20s | **49,88 $** | Création complète du socle 3-tiers |
| **2026-10-10 14:50** | Destruction Sécurisée 1 | 3m 40s | **49,85 $** | Destruction propre via `destroy.ps1`, coût = 0.15 $ |

---

### Bilan de Consommation Actuel :
* **Budget initial alloué** : 50,00 USD
* **Crédit restant estimé** : **~49,85 USD**
* **Consommation totale** : **~0,15 USD** (< 1% du budget alloué)
* **Objectif cible contractuel** : Moins de 35,00 USD consommés sur la totalité du semestre (Respecté avec une marge de > 70%).
| 2026-10-10 15:01 | Destruction | Complete et propre | Credit preserve |
| 2026-10-10 15:12 | Destruction | Complete et propre | Credit preserve |
| 2026-10-10 16:12 | Destruction | Complete et propre | Credit preserve |
| 2026-10-10 16:25 | Destruction | Complete et propre | Credit preserve |
| 2026-10-10 16:34 | Destruction | Complete et propre | Credit preserve |
| 2026-10-10 16:38 | Destruction | Complete et propre | Credit preserve |
| 2026-10-19 22:20 | Reconstruction | Reussie (9 m 41 s) | Ancienne version migree |
| 2026-10-19 22:38 | Destruction | Reussie (4 m 21 s) | Credit preserve |
| 2026-10-19 22:51 | Reconstruction | Reussie (9 m 3 s) | http://cinetrekker-dev-alb-2125156447.us-east-1.elb.amazonaws.com |
| 2026-10-19 23:15 | Destruction | Reussie (4 m 16 s) | Credit preserve |
| 2026-10-19 23:21 | Reconstruction | Reussie (9 m 18 s) | http://cinetrekker-dev-alb-399643046.us-east-1.elb.amazonaws.com |
| 2026-10-19 23:31 | Destruction | Reussie (4 m 21 s) | Credit preserve |
| 2026-11-18 14:04 | Reconstruction | Reussie (19 m 58 s) | http://cinetrekker-dev-alb-2015660862.us-east-1.elb.amazonaws.com |
| 2026-11-18 14:48 | Destruction | Reussie (11 m 50 s) | Credit preserve |
| 2026-11-18 16:20 | Reconstruction | Reussie (18 m 8 s) | http://cinetrekker-dev-alb-1866094766.us-east-1.elb.amazonaws.com |
| 2026-11-18 19:42 | Reconstruction | Reussie (18 m 15 s) | http://cinetrekker-dev-alb-1655245738.us-east-1.elb.amazonaws.com |
| 2026-11-19 00:02 | Destruction | Reussie (6 m 14 s) | Credit preserve |
| 2026-11-19 00:22 | Reconstruction | Reussie (17 m 59 s) | http://cinetrekker-dev-alb-705832378.us-east-1.elb.amazonaws.com |
| 2026-11-19 01:00 | Destruction | Reussie (5 m 44 s) | Credit preserve |
| 2026-11-19 01:06 | Reconstruction | Reussie (18 m 55 s) | http://cinetrekker-dev-alb-757544688.us-east-1.elb.amazonaws.com |
| 2026-11-19 01:48 | Destruction | Reussie (5 m 29 s) | Credit preserve |
| 2026-11-19 02:21 | Destruction | Reussie (0 m 4 s) | Credit preserve |
| 2026-11-19 02:43 | Reconstruction | Reussie (18 m 6 s) | http://cinetrekker-dev-alb-1694118702.us-east-1.elb.amazonaws.com |
| 2026-11-19 03:20 | Destruction | Reussie (5 m 51 s) | Credit preserve |
| 2026-11-19 03:26 | Reconstruction | Reussie (18 m 51 s) | http://cinetrekker-dev-alb-137338461.us-east-1.elb.amazonaws.com |
| 2026-11-19 04:15 | Destruction | Reussie (0 m 18 s) | Credit preserve |
| 2026-11-19 04:15 | Reconstruction | Reussie (17 m 50 s) | http://cinetrekker-dev-alb-448787764.us-east-1.elb.amazonaws.com |
| 2026-11-19 05:24 | Destruction | Reussie (7 m 33 s) | Credit preserve |
| 2026-11-19 05:32 | Reconstruction | Reussie (17 m 53 s) | http://cinetrekker-dev-alb-1949455352.us-east-1.elb.amazonaws.com |
| 2026-11-19 06:02 | Destruction | Reussie (5 m 50 s) | Credit preserve |
| 2026-11-19 06:08 | Reconstruction | Reussie (17 m 54 s) | http://cinetrekker-dev-alb-1891860743.us-east-1.elb.amazonaws.com |
| 2026-11-19 12:08 | Destruction | Reussie (4 m 8 s) | Credit preserve |
| 2026-11-19 12:14 | Reconstruction | Reussie (18 m 1 s) | http://cinetrekker-dev-alb-366775901.us-east-1.elb.amazonaws.com |
| 2026-11-19 13:49 | Destruction | Reussie (5 m 31 s) | Credit preserve |
| 2026-11-19 13:54 | Reconstruction | Reussie (17 m 32 s) | http://cinetrekker-dev-alb-187166051.us-east-1.elb.amazonaws.com |
| 2026-11-19 14:14 | Destruction | Reussie (5 m 30 s) | Credit preserve |
