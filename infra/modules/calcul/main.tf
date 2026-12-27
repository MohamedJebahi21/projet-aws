# ========================================================
# MODULE CALCUL : ALB Public, Launch Template & Auto Scaling Group Multi-AZ
# ========================================================

# 1. Image AMI Amazon Linux 2023
data "aws_ami" "amazon_linux_2023" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al2023-ami-2023.*-x86_64"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# 2. Application Load Balancer (ALB) - Point d'entrée public unique
resource "aws_lb" "main" {
  name               = "${var.prefix}-alb"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [var.alb_security_group_id]
  subnets            = var.public_subnet_ids

  enable_deletion_protection = false

  tags = merge(var.tags, {
    Name = "${var.prefix}-alb"
    Tier = "LoadBalancer"
  })
}

# 3. Target Group avec Contrôle de Santé (Route /health)
resource "aws_lb_target_group" "app" {
  name                 = "${var.prefix}-tg"
  port                 = 8080
  protocol             = "HTTP"
  vpc_id               = var.vpc_id
  target_type          = "instance"
  deregistration_delay = 30 # Accélère le retrait d'une instance défaillante ou lors des tests

  health_check {
    enabled             = true
    path                = "/health"
    port                = "8080"
    protocol            = "HTTP"
    matcher             = "200"
    interval            = 15
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 2
  }

  tags = merge(var.tags, {
    Name = "${var.prefix}-tg"
  })
}

# 4. Listener HTTP port 80 de l'ALB
resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.main.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.app.arn
  }
}

# 5. Launch Template pour les instances EC2 privées
resource "aws_launch_template" "app" {
  name_prefix   = "${var.prefix}-lt-"
  image_id      = data.aws_ami.amazon_linux_2023.id
  instance_type = "t3.micro"

  # Rôle IAM imposé par AWS Academy Learner Lab
  iam_instance_profile {
    name = "LabInstanceProfile"
  }

  # Monitoring détaillé CloudWatch (1 minute) pour déclenchement rapide (< 60s) de l'alarme CPU L6
  monitoring {
    enabled = true
  }

  vpc_security_group_ids = [var.app_security_group_id]

  # Configuration du volume racine EBS gp3
  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_size           = 20
      volume_type           = "gp3"
      delete_on_termination = true
      encrypted             = true
    }
  }

  # User Data automatisé (Provisionnement complet sans intervention manuelle)
  user_data = base64encode(<<-EOF
              #!/bin/bash
              set -ex
              exec > >(tee /var/log/user-data.log|logger -t user-data -s 2>/dev/console) 2>&1

              echo "=== Demarrage de l'initialisation de l'instance ==="

              # 1. Installation directe des paquets sur AMI AL2023 recente (sans 'dnf update -y' pour eviter tout pic CPU inutile au boot)
              dnf install -y nodejs redis6 amazon-cloudwatch-agent tar gzip rsyslog || dnf install -y nodejs redis amazon-cloudwatch-agent tar gzip rsyslog
              systemctl enable --now rsyslog || true
              systemctl enable --now redis6 || systemctl enable --now redis || true

              # 2. Preparation des repertoires applicatifs et des journaux centralises (L6)
              mkdir -p /opt/app /etc/cinetrekker /var/log/cinetrekker
              touch /var/log/cinetrekker/app.log /var/log/messages /var/log/dnf.log /var/log/user-data.log
              chown -R ec2-user:ec2-user /var/log/cinetrekker
              chmod 644 /var/log/cinetrekker/app.log

              # 3. Recuperation securisee du secret DB depuis l'objet S3 chiffre
              echo "Recuperation du mot de passe RDS depuis S3..."
              DB_SECRET_VAL=$(aws s3 cp s3://${var.bucket_name}/${var.db_secret_key} -)

              cat << ENVFILE > /etc/cinetrekker/app.env
              PORT=8080
              DB_HOST=${var.db_host}
              DB_PORT=${var.db_port}
              DB_NAME=${var.db_name}
              DB_USER=${var.db_username}
              DB_PASSWORD=$DB_SECRET_VAL
              S3_BUCKET_NAME=${var.bucket_name}
              AWS_REGION=us-east-1
              REDIS_URL=redis://127.0.0.1:6379
              NODE_ENV=production
              ENVFILE
              chmod 600 /etc/cinetrekker/app.env

              # 4. Recuperation et extraction de l'archive applicative CineTrekker depuis S3
              echo "Recuperation du package CineTrekker depuis S3..."
              aws s3 cp s3://${var.bucket_name}/${var.app_jar_key} /opt/app/cinetrekker.tar.gz
              tar -xzf /opt/app/cinetrekker.tar.gz -C /opt/app

              # 5. Creation du service systemd CineTrekker
              cat << SERVICEFILE > /etc/systemd/system/cinetrekker.service
              [Unit]
              Description=Application Web CineTrekker 3-Tiers
              After=network.target

              [Service]
              Type=simple
              User=ec2-user
              WorkingDirectory=/opt/app
              EnvironmentFile=/etc/cinetrekker/app.env
              ExecStart=/usr/bin/node /opt/app/server.js
              Restart=always
              RestartSec=5
              StandardOutput=append:/var/log/cinetrekker/app.log
              StandardError=append:/var/log/cinetrekker/app.log

              [Install]
              WantedBy=multi-user.target
              SERVICEFILE

              chown -R ec2-user:ec2-user /opt/app /etc/cinetrekker
              systemctl daemon-reload
              systemctl enable cinetrekker.service
              systemctl start cinetrekker.service

              # 6. Configuration et demarrage de l'agent CloudWatch (Journaux Applicatifs + Systeme L6)
              cat << CWCONFIG > /opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json
              {
                "agent": {
                  "metrics_collection_interval": 60,
                  "run_as_user": "root"
                },
                "logs": {
                  "force_flush_interval": 5,
                  "logs_collected": {
                    "files": {
                      "collect_list": [
                        {
                          "file_path": "/var/log/cinetrekker/app.log",
                          "log_group_name": "/aws/ec2/${var.prefix}-app",
                          "log_stream_name": "{instance_id}/cinetrekker-app",
                          "timezone": "UTC"
                        },
                        {
                          "file_path": "/var/log/messages",
                          "log_group_name": "/aws/ec2/${var.prefix}-system",
                          "log_stream_name": "{instance_id}/system-messages",
                          "timezone": "UTC"
                        },
                        {
                          "file_path": "/var/log/user-data.log",
                          "log_group_name": "/aws/ec2/${var.prefix}-system",
                          "log_stream_name": "{instance_id}/user-data",
                          "timezone": "UTC"
                        },
                        {
                          "file_path": "/var/log/dnf.log",
                          "log_group_name": "/aws/ec2/${var.prefix}-system",
                          "log_stream_name": "{instance_id}/dnf-packages",
                          "timezone": "UTC"
                        }
                      ]
                    }
                  }
                }
              }
              CWCONFIG

              /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl \
                -a fetch-config -m ec2 -s -c file:/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json

              echo "=== Fin de l'initialisation de l'instance avec succes ==="
              EOF
  )

  tag_specifications {
    resource_type = "instance"
    tags = merge(var.tags, {
      Name = "${var.prefix}-app-instance"
      Tier = "Application"
    })
  }

  tag_specifications {
    resource_type = "volume"
    tags = merge(var.tags, {
      Name = "${var.prefix}-app-volume"
      Tier = "Application"
    })
  }

  tags = merge(var.tags, {
    Name = "${var.prefix}-launch-template"
  })

  lifecycle {
    create_before_destroy = true
  }
}

# 6. Auto Scaling Group Multi-AZ en sous-réseaux privés (Minimum 2 instances)
resource "aws_autoscaling_group" "app" {
  name_prefix         = "${var.prefix}-asg-"
  min_size            = 2
  max_size            = 4
  desired_capacity    = 2
  vpc_zone_identifier = var.private_subnet_ids

  target_group_arns         = [aws_lb_target_group.app.arn]
  health_check_type         = "ELB" # Contrôle de santé basé sur l'ALB
  health_check_grace_period = 180

  launch_template {
    id      = aws_launch_template.app.id
    version = "$Latest"
  }

  # Déploiement progressif sans interruption de service (Rolling update)
  instance_refresh {
    strategy = "Rolling"
    preferences {
      min_healthy_percentage = 50
      instance_warmup        = 120
    }
    triggers = ["tag"]
  }

  tag {
    key                 = "Name"
    value               = "${var.prefix}-asg-instance"
    propagate_at_launch = true
  }

  tag {
    key                 = "Tier"
    value               = "Application"
    propagate_at_launch = true
  }

  dynamic "tag" {
    for_each = var.tags
    content {
      key                 = tag.key
      value               = tag.value
      propagate_at_launch = true
    }
  }

  lifecycle {
    create_before_destroy = true
  }
}

# 7. Politiques d'Auto Scaling Simples et Claires (liées à nos alarmes CloudWatch)
# Permet d'absorber les pics de charge en créant automatiquement une 3ème ou 4ème instance EC2

# Politique 2 : Simple Scaling - Échelle vers le haut (+1 instance lors d'un pic de charge)
resource "aws_autoscaling_policy" "scale_out" {
  name                   = "${var.prefix}-scale-out"
  scaling_adjustment     = 1
  adjustment_type        = "ChangeInCapacity"
  cooldown               = 60
  autoscaling_group_name = aws_autoscaling_group.app.name
}

# Politique 3 : Simple Scaling - Échelle vers le bas (-1 instance quand la charge redescend)
resource "aws_autoscaling_policy" "scale_in" {
  name                   = "${var.prefix}-scale-in"
  scaling_adjustment     = -1
  adjustment_type        = "ChangeInCapacity"
  cooldown               = 120
  autoscaling_group_name = aws_autoscaling_group.app.name
}
