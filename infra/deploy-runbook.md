# Deploy runbook

Every manual step for production, in order, and who does it (decision 0013). Nothing here runs from CI. Started in M6 iteration 6 with the settings the workflows need; iteration 7 adds the first deploy, the secrets and the Twilio number.

**Who:** the owner, from their own terminal. Claude writes the steps and reads plans, but never runs `apply`, sets a secret or sees a value.

## A terminal that runs Terraform

Every new terminal, one line at a time:

```
eval "$(aws configure export-credentials --profile overlap --format env)"; unset AWS_PROFILE
aws sts get-caller-identity --query Account --output text      # 703230062731
export CLOUDFLARE_API_TOKEN="$(security find-generic-password -s overlap-cloudflare-api-token -w)"
export TEMPORAL_CLOUD_API_KEY="$(security find-generic-password -s overlap-temporal-cloud-api-key -w)"
echo "cloudflare=${#CLOUDFLARE_API_TOKEN} temporal=${#TEMPORAL_CLOUD_API_KEY}"   # both above 0
terraform -chdir=infra plan -out=plan.tfplan
terraform -chdir=infra apply plan.tfplan                        # after reading the plan
```

- The AWS keys come from the CLI because Terraform can't read the `mgmt` profile's `aws login` session. They last about an hour; run the first line again when Terraform says the token expired.
- **Saving a key in the Keychain:** copy it from the provider's dialog, then save it only if it's whole. For a Temporal key (a JWT, so two dots):
  ```
  v=$(pbpaste | tr -d '[:space:]'); n=$(tr -cd . <<<"$v" | wc -c | tr -d ' '); echo "length=${#v} dots=$n"
  [[ $n == 2 ]] && security add-generic-password -U -a "$USER" -s overlap-temporal-cloud-api-key -w "$v" && echo saved; unset v; pbcopy </dev/null
  ```
  The interactive `-w` prompt cut long keys short. To check a key, compare lengths and dot counts; never paste the value anywhere.

## GitHub settings

Set with `gh variable set NAME --body …` and `gh secret set NAME` (which prompts, so values stay out of shell history). Each workflow checks its own and stops, naming what's missing, before it changes anything.

| Name | Kind | Used by | Value |
| --- | --- | --- | --- |
| `AWS_PLAN_ROLE_ARN` | variable | `infra-plan.yml` | `terraform -chdir=infra output -raw plan_role_arn` |
| `TF_STATE_BUCKET` | variable | `infra-plan.yml` | `overlap-tfstate-703230062731` |
| `CLOUDFLARE_ACCOUNT_ID` | variable | `infra-plan.yml`, `deploy.yml` | the Cloudflare account id |
| `TEMPORAL_ACCOUNT_ID` | variable | `infra-plan.yml` | `k0v4f` |
| `TF_PLAN_CLOUDFLARE_API_TOKEN` | secret | `infra-plan.yml` | a Cloudflare token with only Read on Cloudflare Tunnel and Workers VPC |
| `TF_PLAN_TEMPORAL_CLOUD_API_KEY` | secret | `infra-plan.yml` | a key for a Temporal service account with Read account access |
| `AWS_DEPLOY_ROLE_ARN` | variable | `deploy.yml`, `workers-deploy.yml` | `terraform -chdir=infra output -raw deploy_role_arn`. **Set it only for the first deploy (iteration 7): once set, every push to `main` deploys** |
| `CLOUDFLARE_API_TOKEN` | secret | `deploy.yml` | a Cloudflare token that can edit Workers (iteration 7) |

## What the deploy workflows check before deploying

- `deploy.yml`: `AWS_DEPLOY_ROLE_ARN`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set; `wrangler.jsonc` has no placeholder Hyperdrive id; the Worker's secrets `TWILIO_AUTH_TOKEN`, `ANTHROPIC_API_KEY`, `ADMIN_TOKEN` and `TEMPORAL_API_KEY` exist in `--env production`.
- `workers-deploy.yml`: ECR has the commit's image; `overlap/worker` has all five keys (`TEMPORAL_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_MESSAGING_SERVICE_SID`, `SEND_ONLY_TO`).
- With `worker_count = 0`, `workers-deploy.yml` rolls the service but promotes nothing. After raising it, run **Workers deploy** by hand to promote.
