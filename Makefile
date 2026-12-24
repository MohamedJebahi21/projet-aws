# Cross-platform entry points (Linux, macOS, WSL, Git Bash).
# Windows users can still double-click the LANCER_*.bat files.
TF_DIR := infra/environments/dev

.PHONY: help deploy destroy fmt validate lint check

help:
	@echo "make deploy    Build the app and deploy the AWS infrastructure"
	@echo "make destroy   Destroy every AWS resource and stop billing"
	@echo "make check     Run fmt, validate and lint (no AWS credentials needed)"

deploy:
	bash scripts/deploy.sh

destroy:
	bash scripts/destroy.sh

fmt:
	terraform fmt -recursive infra

validate:
	cd $(TF_DIR) && terraform init -backend=false -input=false && terraform validate

lint:
	tflint --init && tflint --recursive --minimum-failure-severity=error

check:
	terraform fmt -check -recursive infra
	$(MAKE) validate lint
