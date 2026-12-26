output "dashboard_name" {
  description = "Nom du tableau de bord CloudWatch"
  value       = aws_cloudwatch_dashboard.main.dashboard_name
}

output "app_log_group_name" {
  description = "Nom du groupe CloudWatch Logs applicatifs"
  value       = aws_cloudwatch_log_group.app_logs.name
}

output "system_log_group_name" {
  description = "Nom du groupe CloudWatch Logs système"
  value       = aws_cloudwatch_log_group.system_logs.name
}

output "unhealthy_alarm_arn" {
  description = "ARN de l'alarme cibles non saines"
  value       = aws_cloudwatch_metric_alarm.unhealthy_targets.arn
}

output "high_cpu_alarm_arn" {
  description = "ARN de l'alarme CPU élevé"
  value       = aws_cloudwatch_metric_alarm.high_cpu.arn
}

output "high_traffic_alarm_arn" {
  description = "ARN de l'alarme trafic HTTP élevé"
  value       = aws_cloudwatch_metric_alarm.high_traffic.arn
}

output "sns_alerts_topic_arn" {
  description = "ARN du topic SNS de notification email des alarmes CloudWatch"
  value       = aws_sns_topic.alerts.arn
}
