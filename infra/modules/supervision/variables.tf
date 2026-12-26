variable "prefix" {
  description = "Préfixe des ressources"
  type        = string
}

variable "asg_name" {
  description = "Nom de l'Auto Scaling Group"
  type        = string
}

variable "alb_arn_suffix" {
  description = "Suffixe ARN de l'ALB"
  type        = string
}

variable "target_group_arn_suffix" {
  description = "Suffixe ARN du Target Group"
  type        = string
}

variable "db_instance_id" {
  description = "Identifiant de l'instance RDS"
  type        = string
}

variable "scale_out_policy_arn" {
  description = "ARN de la politique de Scale-Out pour déclencher l'ajout d'instances"
  type        = string
  default     = ""
}

variable "scale_in_policy_arn" {
  description = "ARN de la politique de Scale-In pour réduire le nombre d'instances quand la charge redescend"
  type        = string
  default     = ""
}

variable "alert_emails" {
  description = "Liste des adresses email abonnées au topic SNS pour recevoir les alertes CloudWatch (ALARM et OK)"
  type        = list(string)
  default     = []
}

variable "tags" {
  description = "Étiquettes par défaut"
  type        = map(string)
  default     = {}
}
