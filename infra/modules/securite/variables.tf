variable "prefix" {
  description = "Préfixe des ressources"
  type        = string
}

variable "vpc_id" {
  description = "ID du VPC"
  type        = string
}

variable "vpc_cidr" {
  description = "Bloc CIDR du VPC (utilisé pour restreindre le DNS au résolveur interne VPC+2)"
  type        = string
  default     = "10.0.0.0/16"
}

variable "tags" {
  description = "Étiquettes par défaut"
  type        = map(string)
  default     = {}
}
