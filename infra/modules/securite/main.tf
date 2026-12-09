# ========================================================
# MODULE SÉCURITÉ (DURCI LIVRABLE L6)
# Groupes de Sécurité Chaînés par Référence & Moindre Privilège Strict :
# - Aucune administration (22/3389) ni base (5432) sur 0.0.0.0/0
# - Egress filtré au strict nécessaire (DNS restreint au résolveur VPC+2,
#   HTTP 80 restreint au service local IMDSv2 169.254.169.254/32,
#   0 egress sur RDS)
# ========================================================

locals {
  vpc_dns_cidrs = ["${cidrhost(var.vpc_cidr, 2)}/32", "169.254.169.253/32"]
  imds_cidr     = "169.254.169.254/32"
}

# 1. Groupe de Sécurité pour l'Application Load Balancer (ALB)
resource "aws_security_group" "alb" {
  name        = "${var.prefix}-alb-sg"
  description = "Controle acces public unique pour Application Load Balancer"
  vpc_id      = var.vpc_id

  tags = merge(var.tags, {
    Name = "${var.prefix}-alb-sg"
    Tier = "Public-ALB"
  })
}

# Justification : Point d'entrée unique HTTP pour les utilisateurs Web depuis Internet
resource "aws_security_group_rule" "alb_ingress_http" {
  type              = "ingress"
  from_port         = 80
  to_port           = 80
  protocol          = "tcp"
  cidr_blocks       = ["0.0.0.0/0"]
  description       = "Entree Web publique HTTP unique sur ALB"
  security_group_id = aws_security_group.alb.id
}

# Justification : L'ALB ne peut émettre du trafic QUE vers les instances EC2 applicatives sur le port 8080
resource "aws_security_group_rule" "alb_egress_to_app" {
  type                     = "egress"
  from_port                = 8080
  to_port                  = 8080
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.app.id
  description              = "Acheminement strict vers le groupe applicatif EC2 (port 8080)"
  security_group_id        = aws_security_group.alb.id
}

# 2. Groupe de Sécurité Applicatif (Instances EC2 privées ASG)
resource "aws_security_group" "app" {
  name        = "${var.prefix}-app-sg"
  description = "Controle acces prive durci (L6) pour la couche applicative EC2"
  vpc_id      = var.vpc_id

  tags = merge(var.tags, {
    Name = "${var.prefix}-app-sg"
    Tier = "Private-App"
  })
}

# Justification : Seul l'ALB est autorisé à interroger le serveur Node.js (port 8080)
resource "aws_security_group_rule" "app_ingress_from_alb" {
  type                     = "ingress"
  from_port                = 8080
  to_port                  = 8080
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.alb.id
  description              = "Trafic HTTP 8080 autorise uniquement depuis alb-sg"
  security_group_id        = aws_security_group.app.id
}

# Justification : Connexions SQL chiffrées TLS vers l'instance RDS PostgreSQL uniquement (chaînage SG)
resource "aws_security_group_rule" "app_egress_to_rds" {
  type                     = "egress"
  from_port                = 5432
  to_port                  = 5432
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.rds.id
  description              = "Acces PostgreSQL 5432 strictement limite vers rds-sg"
  security_group_id        = aws_security_group.app.id
}

# Justification : Flux HTTPS chiffrés vers S3 VPC Gateway Endpoint, CloudWatch Logs/Metrics, SSM et dépôts AL2023 dnf
resource "aws_security_group_rule" "app_egress_https" {
  type              = "egress"
  from_port         = 443
  to_port           = 443
  protocol          = "tcp"
  cidr_blocks       = ["0.0.0.0/0"]
  description       = "Sortie HTTPS chiffree (S3 Endpoint, CloudWatch Logs, SSM, depots dnf AL2023)"
  security_group_id = aws_security_group.app.id
}

# Durcissement L6 : Suppression de 0.0.0.0/0 sur UDP 53 -> restreint au résolveur DNS interne AWS VPC (10.0.0.2/32 & 169.254.169.253/32)
resource "aws_security_group_rule" "app_egress_dns_udp" {
  type              = "egress"
  from_port         = 53
  to_port           = 53
  protocol          = "udp"
  cidr_blocks       = local.vpc_dns_cidrs
  description       = "Resolution DNS UDP restreinte au resolveur interne AWS VPC"
  security_group_id = aws_security_group.app.id
}

# Durcissement L6 : Suppression de 0.0.0.0/0 sur TCP 53 -> restreint au résolveur DNS interne AWS VPC (10.0.0.2/32 & 169.254.169.253/32)
resource "aws_security_group_rule" "app_egress_dns_tcp" {
  type              = "egress"
  from_port         = 53
  to_port           = 53
  protocol          = "tcp"
  cidr_blocks       = local.vpc_dns_cidrs
  description       = "Resolution DNS TCP restreinte au resolveur interne AWS VPC"
  security_group_id = aws_security_group.app.id
}

# Durcissement L6 : Suppression de HTTP 80 vers 0.0.0.0/0 -> restreint uniquement au service local IMDSv2 (169.254.169.254/32)
resource "aws_security_group_rule" "app_egress_imds" {
  type              = "egress"
  from_port         = 80
  to_port           = 80
  protocol          = "tcp"
  cidr_blocks       = [local.imds_cidr]
  description       = "Acces local IMDSv2 (LabInstanceProfile STS & metadonnees AZ) sans HTTP Internet"
  security_group_id = aws_security_group.app.id
}

# 3. Groupe de Sécurité Base de Données (Amazon RDS PostgreSQL)
# Durcissement L6 : 0 règle egress (aucune connexion sortante initiée par la base)
resource "aws_security_group" "rds" {
  name        = "${var.prefix}-rds-sg"
  description = "Controle acces strictement prive pour RDS PostgreSQL (zero egress)"
  vpc_id      = var.vpc_id

  tags = merge(var.tags, {
    Name = "${var.prefix}-rds-sg"
    Tier = "Private-Database"
  })
}

# Justification : Seules les instances applicatives de app-sg peuvent ouvrir une session PostgreSQL
resource "aws_security_group_rule" "rds_ingress_from_app" {
  type                     = "ingress"
  from_port                = 5432
  to_port                  = 5432
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.app.id
  description              = "Connexion PostgreSQL 5432 autorisee exclusivement depuis app-sg"
  security_group_id        = aws_security_group.rds.id
}
