# Sets up a terminal for the deploy runbook. Every new terminal starts blank, so first:
#
#   source infra/terminal.sh
#
# Who: the owner, from the repo root. It reads keys from the Keychain into this terminal only and
# prints lengths, never values. The AWS keys last about an hour: source it again when they expire
# (`aws sso login --profile overlap` first if the session itself has ended).

eval "$(aws configure export-credentials --profile overlap --format env)"; unset AWS_PROFILE
export AWS_REGION=us-west-2

# keep <name>: saves the clipboard to the Keychain and clears it. k <name>: reads it back, only
# ever inside $(...).
keep() { local v; v=$(pbpaste | tr -d '[:space:]'); [[ -n $v ]] && security add-generic-password -U -a "$USER" -s "$1" -w "$v" && echo "$1: saved ${#v} characters"; pbcopy </dev/null; }
k() { security find-generic-password -s "$1" -w; }

# Terraform's two keys. wrangler lines in the runbook override CLOUDFLARE_API_TOKEN with the
# deploy token.
export CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-api-token)"
export TEMPORAL_CLOUD_API_KEY="$(k overlap-temporal-cloud-api-key)"
export CLOUDFLARE_ACCOUNT_ID="$(gh variable get CLOUDFLARE_ACCOUNT_ID)"

# Expect 703230062731, then three lengths above 0 (the account id is 32).
echo "aws=$(aws sts get-caller-identity --query Account --output text) cloudflare=${#CLOUDFLARE_API_TOKEN} temporal=${#TEMPORAL_CLOUD_API_KEY} account_id=${#CLOUDFLARE_ACCOUNT_ID}"
