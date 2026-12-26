variable "aws_region" {
  description = "Région AWS unique imposée par le Learner Lab"
  type        = string
  default     = "us-east-1"
}

variable "prefix" {
  description = "Préfixe normalisé pour toutes les ressources du groupe"
  type        = string
  default     = "cinetrekker-dev"
}

variable "environment" {
  description = "Nom de l'environnement"
  type        = string
  default     = "dev"
}

variable "db_name" {
  description = "Nom de la base relationnelle PostgreSQL"
  type        = string
  default     = "cinetrekker"
}

variable "db_username" {
  description = "Utilisateur administrateur PostgreSQL"
  type        = string
  default     = "dbadmin"
}

variable "alert_emails" {
  description = "Adresses email de l'équipe recevant les notifications CloudWatch via Amazon SNS (ALARM & OK)"
  type        = list(string)
  default = [
    "mohamed.jebahi21@gmail.com",
    "lamerimohamed870@gmail.com",
    "salmabenkahla40@gmail.com",
    "arijchaibi51@gmail.com",
    "Mohidinemoha5@gmail.com"
  ]
}
