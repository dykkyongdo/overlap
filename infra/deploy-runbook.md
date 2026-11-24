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

## When it fails

What went wrong while setting up M6, and the fix for each.

| What you see | Why | Fix |
| --- | --- | --- |
| State lock `403`, or an account other than 703230062731 | The terminal is using the `mgmt` account | The first line of the terminal routine; check `get-caller-identity` |
| `failed to load assume role ... profile mgmt` | Terraform can't read `aws login` sessions | `aws configure export-credentials` (the terminal routine), and `unset AWS_PROFILE` |
| `aws iam get-role` says `NoSuchEntity` for a role Terraform has | The same thing: the terminal is in another account | Run the terminal routine in that terminal |
| Cloudflare `9106` (missing headers), or Temporal `either APIKey or APIKeyReader must be provided` | `CLOUDFLARE_API_TOKEN` or `TEMPORAL_CLOUD_API_KEY` is empty in this terminal | The two `export` lines; the `echo` line must print lengths above 0 |
| Temporal `Jwt is not in the form of Header.Payload.Signature` | The Keychain holds a cut-off key, or hex (`security -w` prints hex when the value had whitespace) | Save it again with the two lines under "Saving a key in the Keychain"; it needs 2 dots |
| `Could not assume role with OIDC: Not authorized to perform sts:AssumeRoleWithWebIdentity` | The role's trust doesn't match the token's `sub`. This repository uses GitHub's immutable subject, `repo:dykkyongdo@125712030/overlap@1451796048:...`, not `repo:dykkyongdo/overlap:...`; Terraform's `github_oidc_subject` holds it | Check `gh api repos/dykkyongdo/overlap/actions/oidc/customization/sub` against the variable; `plan` and `apply` after changing it. A push alone changes nothing in AWS |
| A workflow fails with a value that looks like `<...>` | A variable was set to placeholder text | `gh variable list`, then `gh variable set NAME --body <the real value>` |
