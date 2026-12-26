output "alb_dns_name" {
  description = "Nom DNS public de l'Application Load Balancer"
  value       = module.calcul.alb_dns_name
}

output "application_url" {
  description = "URL publique d'accès à l'application web"
  value       = "http://${module.calcul.alb_dns_name}"
}

output "healthcheck_url" {
  description = "URL du contrôle de santé ALB"
  value       = "http://${module.calcul.alb_dns_name}/health"
}

output "s3_artifacts_bucket" {
  description = "Nom du bucket S3 d'artefacts"
  value       = module.stockage.bucket_name
}

output "cloudwatch_dashboard" {
  description = "Nom du tableau de bord CloudWatch"
  value       = module.supervision.dashboard_name
}

output "cloudwatch_app_log_group" {
  description = "Groupe CloudWatch Logs des journaux applicatifs (L6)"
  value       = module.supervision.app_log_group_name
}

output "cloudwatch_system_log_group" {
  description = "Groupe CloudWatch Logs des journaux système (L6)"
  value       = module.supervision.system_log_group_name
}

output "sns_alerts_topic_arn" {
  description = "ARN du topic Amazon SNS pour les notifications email CloudWatch"
  value       = module.supervision.sns_alerts_topic_arn
}

output "nat_public_ip" {
  description = "IP publique élastique (EIP) de la NAT Gateway"
  value       = module.reseau.nat_public_ip
}

output "nat_gateway_id" {
  description = "ID de la passerelle NAT Gateway managée"
  value       = module.reseau.nat_gateway_id
}

output "db_endpoint" {
  description = "Endpoint privé de l'instance PostgreSQL RDS"
  value       = module.base_de_donnees.db_endpoint
}
