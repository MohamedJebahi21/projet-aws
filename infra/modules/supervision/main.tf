# ========================================================
# MODULE SUPERVISION (LIVRABLE L6)
# - Journalisation centralisée CloudWatch Logs (Applicatifs + Système)
# - Notifications Email temps réel via Amazon SNS (ALARM + retour OK)
# - Alarmes CloudWatch déclenchables en direct pendant la présentation
# - Tableau de bord unifié (Métriques Infra/RDS + Journaux en direct)
# ========================================================

# 0. Topic Amazon SNS & Abonnements Email de l'Équipe (Alertes CloudWatch ALARM + OK)
resource "aws_sns_topic" "alerts" {
  name         = "${var.prefix}-cloudwatch-alerts"
  display_name = "CineTrekker AWS CloudWatch Alerts"

  tags = merge(var.tags, {
    Name = "${var.prefix}-cloudwatch-alerts"
  })
}

resource "aws_sns_topic_subscription" "email_alerts" {
  for_each  = toset(var.alert_emails)
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = each.value
}

# 1a. Groupe de Logs CloudWatch — Journaux Applicatifs Node.js (/var/log/cinetrekker/app.log)
resource "aws_cloudwatch_log_group" "app_logs" {
  name              = "/aws/ec2/${var.prefix}-app"
  retention_in_days = 1

  tags = merge(var.tags, {
    Name    = "${var.prefix}-cloudwatch-app-logs"
    LogType = "Application"
  })
}

# 1b. Groupe de Logs CloudWatch — Journaux Système Linux (/var/log/messages, user-data.log, dnf.log)
resource "aws_cloudwatch_log_group" "system_logs" {
  name              = "/aws/ec2/${var.prefix}-system"
  retention_in_days = 1

  tags = merge(var.tags, {
    Name    = "${var.prefix}-cloudwatch-system-logs"
    LogType = "System"
  })
}

# 2. Alarme 1 (Déclenchable en direct #1) : Cibles Non Saines sur l'ALB (UnHealthyHostCount >= 1)
# Déclenchée en < 60s via : python scripts/chaos_inject.py health_path
resource "aws_cloudwatch_metric_alarm" "unhealthy_targets" {
  alarm_name          = "${var.prefix}-alarm-unhealthy-hosts"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "UnHealthyHostCount"
  namespace           = "AWS/ApplicationELB"
  period              = 60
  statistic           = "Maximum"
  threshold           = 1
  alarm_description   = "Alerte L6 : Au moins une instance applicative echoue au controle de sante ALB (/health)"
  treat_missing_data  = "notBreaching"

  dimensions = {
    TargetGroup  = var.target_group_arn_suffix
    LoadBalancer = var.alb_arn_suffix
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  ok_actions    = [aws_sns_topic.alerts.arn]

  tags = merge(var.tags, {
    Name = "${var.prefix}-alarm-unhealthy-hosts"
  })
}

# 3. Alarme 2 (Déclenchable en direct #2) : Utilisation CPU Élevée sur l'ASG (> 25% sur 2 min consécutives)
# evaluation_periods = 2 ignore le pic bref d'installation au démarrage EC2 (~40s) et ne se déclenche que sous vrai test de charge
resource "aws_cloudwatch_metric_alarm" "high_cpu" {
  alarm_name          = "${var.prefix}-alarm-high-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "CPUUtilization"
  namespace           = "AWS/EC2"
  period              = 60
  statistic           = "Average"
  threshold           = 25
  alarm_description   = "Alerte L6 : La charge CPU moyenne de l'ASG depasse 25% pendant 2 min consecutives (declenche Scale-Out)"
  treat_missing_data  = "notBreaching"

  dimensions = {
    AutoScalingGroupName = var.asg_name
  }

  alarm_actions = compact([var.scale_out_policy_arn, aws_sns_topic.alerts.arn])
  ok_actions    = [aws_sns_topic.alerts.arn]

  tags = merge(var.tags, {
    Name = "${var.prefix}-alarm-high-cpu"
  })
}

# 4. Alarme 3 (Déclenchable en direct #3) : Pic de Trafic HTTP sur l'ALB (> 250 requêtes / min)
# Déclenchée en ~60s lors d'un test de charge et active le Scale-Out ASG
resource "aws_cloudwatch_metric_alarm" "high_traffic" {
  alarm_name          = "${var.prefix}-alarm-high-traffic"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "RequestCount"
  namespace           = "AWS/ApplicationELB"
  period              = 60
  statistic           = "Sum"
  threshold           = 250
  alarm_description   = "Alerte L6 : Trafic eleve sur l'ALB (> 250 requetes/min), declenchement Auto Scaling"
  treat_missing_data  = "notBreaching"

  dimensions = {
    LoadBalancer = var.alb_arn_suffix
  }

  alarm_actions = compact([var.scale_out_policy_arn, aws_sns_topic.alerts.arn])
  ok_actions    = [aws_sns_topic.alerts.arn]

  tags = merge(var.tags, {
    Name = "${var.prefix}-alarm-high-traffic"
  })
}

# 5. Tableau de Bord Unifié CloudWatch (Métriques 3-Tiers + Journaux Applicatifs & Système)
resource "aws_cloudwatch_dashboard" "main" {
  dashboard_name = "${var.prefix}-supervision-dashboard"

  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric"
        x      = 0
        y      = 0
        width  = 12
        height = 6
        properties = {
          title   = "Santé des Cibles ALB (Healthy vs Unhealthy)"
          view    = "timeSeries"
          stacked = false
          metrics = [
            ["AWS/ApplicationELB", "HealthyHostCount", "TargetGroup", var.target_group_arn_suffix, "LoadBalancer", var.alb_arn_suffix, { color = "#2ca02c" }],
            [".", "UnHealthyHostCount", ".", ".", ".", ".", { color = "#d62728" }]
          ]
          period = 60
          region = "us-east-1"
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 0
        width  = 12
        height = 6
        properties = {
          title   = "Utilisation CPU Auto Scaling (%)"
          view    = "timeSeries"
          stacked = false
          metrics = [
            ["AWS/EC2", "CPUUtilization", "AutoScalingGroupName", var.asg_name, { color = "#1f77b4" }]
          ]
          period = 60
          region = "us-east-1"
          yAxis = {
            left = { min = 0, max = 100 }
          }
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 6
        width  = 12
        height = 6
        properties = {
          title   = "Nombre de Requêtes & Erreurs HTTP ALB"
          view    = "timeSeries"
          stacked = false
          metrics = [
            ["AWS/ApplicationELB", "RequestCount", "LoadBalancer", var.alb_arn_suffix, { stat = "Sum", color = "#17becf" }],
            [".", "HTTPCode_Target_5XX_Count", ".", ".", { stat = "Sum", color = "#e377c2" }]
          ]
          period = 60
          region = "us-east-1"
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 6
        width  = 12
        height = 6
        properties = {
          title   = "Connexions Actives RDS PostgreSQL"
          view    = "timeSeries"
          stacked = false
          metrics = [
            ["AWS/RDS", "DatabaseConnections", "DBInstanceIdentifier", var.db_instance_id, { stat = "Average", color = "#ff7f0e" }]
          ]
          period = 60
          region = "us-east-1"
        }
      },
      {
        type   = "log"
        x      = 0
        y      = 12
        width  = 12
        height = 6
        properties = {
          title  = "Journaux Applicatifs Centralisés (/aws/ec2/${var.prefix}-app)"
          region = "us-east-1"
          view   = "table"
          query  = "SOURCE '/aws/ec2/${var.prefix}-app' | fields @timestamp, @logStream, @message | sort @timestamp desc | limit 50"
        }
      },
      {
        type   = "log"
        x      = 12
        y      = 12
        width  = 12
        height = 6
        properties = {
          title  = "Journaux Système Centralisés (/aws/ec2/${var.prefix}-system)"
          region = "us-east-1"
          view   = "table"
          query  = "SOURCE '/aws/ec2/${var.prefix}-system' | fields @timestamp, @logStream, @message | sort @timestamp desc | limit 50"
        }
      }
    ]
  })
}
