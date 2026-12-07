# Deploy runbook

Every manual step for production, in order, and who does it (decision 0013). Nothing here runs from CI. The first deploy, its secrets and the Twilio number are under "The first deploy" (M6, iteration 7).

**Who:** the owner, from their own terminal. Claude writes the steps and reads plans, but never runs `apply`, sets a secret or sees a value.

## A terminal that runs Terraform

Every new terminal starts blank: no AWS account, no keys, no helpers. `source infra/terminal.sh` does the first five lines below and defines `keep` and `k` (see "The first deploy"); it prints the account and three lengths. By hand, one line at a time:

```
eval "$(aws configure export-credentials --profile overlap --format env)"; unset AWS_PROFILE
aws sts get-caller-identity --query Account --output text      # 703230062731
export CLOUDFLARE_API_TOKEN="$(security find-generic-password -s overlap-cloudflare-api-token -w)"
export TEMPORAL_CLOUD_API_KEY="$(security find-generic-password -s overlap-temporal-cloud-api-key -w)"
echo "cloudflare=${#CLOUDFLARE_API_TOKEN} temporal=${#TEMPORAL_CLOUD_API_KEY}"   # both above 0
terraform -chdir=infra init -backend-config="bucket=overlap-tfstate-$(aws sts get-caller-identity --query Account --output text)"   # once per clone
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
| `BUDGET_EMAIL` | secret | `infra-plan.yml` | the address in `terraform.tfvars`' `budget_email`, so the plan matches what is applied |

## What the deploy workflows check before deploying

- `deploy.yml`: `AWS_DEPLOY_ROLE_ARN`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set; `wrangler.jsonc` has no placeholder Hyperdrive id; the Worker's secrets `TWILIO_AUTH_TOKEN`, `ANTHROPIC_API_KEY`, `ADMIN_TOKEN` and `TEMPORAL_API_KEY` exist in `--env production`, and the web Worker's `ADMIN_TOKEN`.
- `workers-deploy.yml`: ECR has the commit's image; `overlap/worker` has all five keys (`TEMPORAL_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_MESSAGING_SERVICE_SID`, `SEND_ONLY_TO`).
- With `worker_count = 0`, `workers-deploy.yml` rolls the service but promotes nothing. After raising it, run **Workers deploy** by hand to promote.

## The first deploy

Once, in this order. Each step says how to check it. Run them in a terminal set up by the routine above, from the repo root. Each was checked on the first deploy (2026-11-26); "When it fails" below has what went wrong then.

Three helpers for this terminal (`source infra/terminal.sh` sets them too). Copy the value last, then type the `keep` line by hand: pasting the line puts the line itself on the clipboard, and `keep` saves that. Check the length it prints. `keep` saves what's on the clipboard to the Keychain and clears the clipboard; `k` reads it back, only ever inside `$(...)`:

```
keep() { local v; v=$(pbpaste | tr -d '[:space:]'); [[ -n $v ]] && security add-generic-password -U -a "$USER" -s "$1" -w "$v" && echo "$1: saved ${#v} characters"; pbcopy </dev/null; }
k() { security find-generic-password -s "$1" -w; }
export AWS_REGION=us-west-2 CLOUDFLARE_ACCOUNT_ID="$(gh variable get CLOUDFLARE_ACCOUNT_ID)"
```

### 1. The tunnel

`cloudflared` needs only its token: Workers VPC routes through the tunnel with no ingress rules [V]. It connects over QUIC, outbound UDP 7844, which the task's security group allows.

```
t=$(curl -fsS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/cfd_tunnel/$(terraform -chdir=infra output -raw tunnel_id)/token" | jq -r .result)
echo "length=${#t}"                                             # a few hundred
aws secretsmanager put-secret-value --secret-id overlap/tunnel --secret-string "$t" --query VersionId --output text; unset t
```

Add `tunnel_count = 1` to `infra/terraform.tfvars`, then `plan` (one change: the service's count) and `apply`.

**Check:** about a minute later this prints `healthy`:

```
curl -fsS -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/cfd_tunnel/$(terraform -chdir=infra output -raw tunnel_id)" | jq -r .result.status
```

Cost from here: about US$9 a month for the task [I].

### 2. A Cloudflare token for deploys

In the Cloudflare dashboard, My Profile, API Tokens: create one from the "Edit Cloudflare Workers" template, limited to this account, and add **Hyperdrive Edit**. The deploys of 2026-11-26 worked with a token made this way [S, as the owner recalls it; the token's permissions weren't read back]. Copy it, then:

```
keep overlap-cloudflare-deploy-token
```

It is used twice: here for `wrangler`, and as GitHub's `CLOUDFLARE_API_TOKEN` (step 6). Every `wrangler` line below starts with `CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-deploy-token)"` so it doesn't use Terraform's token.

### 3. Hyperdrive

Made once, here, so the database password never enters Terraform's state (decision 0014). The tunnel must be healthy first.

```
pw=$(aws secretsmanager get-secret-value --secret-id overlap/database --query SecretString --output text | jq -r .DATABASE_URL | sed -E 's#^postgres://overlap:([^@]*)@.*#\1#'); echo "length=${#pw}"   # 32
CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-deploy-token)" pnpm --filter @overlap/agent exec wrangler hyperdrive create overlap \
  --service-id "$(terraform -chdir=infra output -raw vpc_service_id)" --database overlap --user overlap --password "$pw" --scheme postgresql; unset pw
```

It prints the config's `id` (32 hex characters, not a secret). If wrangler then offers to add the binding to the config for you, press Ctrl-C (and `git checkout packages/agent/wrangler.jsonc` if it wrote anything): it would add a second, top-level binding. Put the id in `wrangler.jsonc`:

```
sed -i '' 's/00000000000000000000000000000000/<the id>/' packages/agent/wrangler.jsonc
git diff --stat                                                 # one line in wrangler.jsonc
```

**Don't merge that change yet:** it is the first deploy (step 7).

After a database password rotation (`db_password_version`), run `wrangler hyperdrive update <id> --origin-password …` the same way, and restart the worker.

### 4. Temporal's key and Twilio

- **Temporal:** in Temporal Cloud, Settings, Service Accounts, `overlap-app`: create an API key (90 days is fine; put the expiry in your calendar). Copy it, then `keep overlap-temporal-app-api-key` (it should say about 300 characters or more).
- **Twilio:**
  1. Buy a local Canadian number with SMS (about US$1.15 a month [S]). It only ever texts your own phone (design 0001, item 17).
  2. Messaging, Services: create a Messaging Service `overlap`, add the number to its sender pool, and turn on Advanced Opt-Out with the default English keywords.
  3. Copy each of these, running the `keep` line after each copy:
     ```
     keep overlap-twilio-account-sid              # AC…, 34 characters
     keep overlap-twilio-auth-token               # 32 characters
     keep overlap-twilio-messaging-service-sid    # MG…, 34 characters
     ```
  4. Your own phone, in E.164 (`+1604…`): copy it from a note, then `keep overlap-my-phone`.
- **Claude:** copy a key from the Anthropic console, then `keep overlap-anthropic-api-key`.
- **The admin token** is made here, not copied: `security add-generic-password -U -a "$USER" -s overlap-admin-token -w "$(openssl rand -hex 32)"`.

### 5. The secrets

The worker's, as one JSON secret (all five keys, or the task won't start):

```
aws secretsmanager put-secret-value --secret-id overlap/worker --query VersionId --output text --secret-string "$(jq -n \
  --arg t "$(k overlap-temporal-app-api-key)" --arg s "$(k overlap-twilio-account-sid)" --arg a "$(k overlap-twilio-auth-token)" \
  --arg m "$(k overlap-twilio-messaging-service-sid)" --arg p "$(k overlap-my-phone)" \
  '{TEMPORAL_API_KEY: $t, TWILIO_ACCOUNT_SID: $s, TWILIO_AUTH_TOKEN: $a, TWILIO_MESSAGING_SERVICE_SID: $m, SEND_ONLY_TO: $p}')"
```

The agent Worker's. The Worker doesn't exist yet, so wrangler makes an empty one to hold them [V, 2026-11-26]:

```
jq -n --arg t "$(k overlap-temporal-app-api-key)" --arg s "$(k overlap-twilio-account-sid)" --arg a "$(k overlap-twilio-auth-token)" \
  --arg m "$(k overlap-twilio-messaging-service-sid)" --arg p "$(k overlap-my-phone)" --arg c "$(k overlap-anthropic-api-key)" --arg d "$(k overlap-admin-token)" \
  '{TEMPORAL_API_KEY: $t, TWILIO_ACCOUNT_SID: $s, TWILIO_AUTH_TOKEN: $a, TWILIO_MESSAGING_SERVICE_SID: $m, SEND_ONLY_TO: $p, OWNER_ALERT_TO: $p, ANTHROPIC_API_KEY: $c, ADMIN_TOKEN: $d, SEND_MODE: "live"}' |
  CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-deploy-token)" pnpm --filter @overlap/agent exec wrangler secret bulk --env production
```

**Check** (names only): `CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-deploy-token)" pnpm --filter @overlap/agent exec wrangler secret list --env production | jq -r '.[].name'` lists nine.

`OWNER_ALERT_TO` is your own phone: when a member says they feel unsafe, the Worker texts it "a report is waiting", with no name and none of their words (design 0004, section 5). Unset, the report is only a `SAFETY:` line in the Worker's log. On a Worker that is already deployed, add it by itself; it takes effect at once, with no deploy:

```
k overlap-my-phone | CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-deploy-token)" pnpm --filter @overlap/agent exec wrangler secret put OWNER_ALERT_TO --env production
```

The web Worker's one secret is the same admin token: the inbox's login checks it, signs its cookie with it, and sends it on every call to the agent (design 0004, section 6). `deploy.yml` stops if it's missing. Once the web Worker exists (its first deploy), and before the first deploy that has a login:

```
k overlap-admin-token | CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-deploy-token)" pnpm --filter @overlap/web exec wrangler secret put ADMIN_TOKEN --env production
```

To rotate the token, put the new one in both Workers; every browser is then logged out.

**Turnstile, for the sign-up form** (design 0004, section 7). Who: the owner, once. The form makes overlap text a stranger's number, so the agent asks Turnstile whether a person sent it. Without the secret, the agent refuses every sign-up, and nothing else is affected.

1. Dashboard, Turnstile, Add widget: name `overlap sign-up`, hostname `overlap-web.<your subdomain>.workers.dev`, mode Managed. Whether a `workers.dev` hostname is accepted isn't stated [?]; if it's refused, sign-up waits for the domain.
2. The site key is public: put it in `packages/web/wrangler.jsonc`, in `env.production`'s `TURNSTILE_SITE_KEY`, in a pull request.
3. The secret key: copy it, `keep overlap-turnstile-secret`, then:

```
k overlap-turnstile-secret | CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-deploy-token)" pnpm --filter @overlap/agent exec wrangler secret put TURNSTILE_SECRET --env production
```

Locally, `packages/web` already has Cloudflare's test site key, which always passes; add its test secret to `packages/agent/.dev.vars` as `TURNSTILE_SECRET=1x0000000000000000000000000000000AA`.

Then add `send_mode = "live"` to `infra/terraform.tfvars`, `plan` (the worker's task definition is replaced; nothing runs it yet) and `apply`. Live, the worker and the agent text only the numbers in `SEND_ONLY_TO`.

### 6. GitHub

```
gh variable set AWS_DEPLOY_ROLE_ARN --body "$(terraform -chdir=infra output -raw deploy_role_arn)"
k overlap-cloudflare-deploy-token | gh secret set CLOUDFLARE_API_TOKEN
```

**From this line on, every push to `main` that isn't docs-only deploys production.**

### 7. The first deploy

Open a pull request with step 3's one-line change to `wrangler.jsonc` and merge it. Then watch, with `gh run watch` or in the Actions tab:

1. **Deploy:** builds the image (about 5 minutes the first time), runs the migrations, deploys the Worker. Its log prints the Worker's URL, `https://overlap-agent.<your subdomain>.workers.dev`.
2. **Workers deploy:** moves the service to the image and stops at "worker_count is 0".

Add `worker_count = 1` to `infra/terraform.tfvars`, `plan`, `apply`. Then run **Workers deploy** by hand (`gh workflow run "Workers deploy"`): it rolls the task and promotes the build.

**Check:** the run's summary says "Promoted: … is current in overlap-workers", and `/overlap/worker`'s log starts with `worker: build <commit> in overlap-workers`.

Cost from here: about US$9 a month more for the worker task [I].

### 8. Twilio's webhook

In the Messaging Service, Integration: "Send a webhook", `https://overlap-agent.<your subdomain>.workers.dev/twilio/inbound`, HTTP POST. The Worker checks Twilio's signature against that exact URL, so no trailing slash and no query string.

### 9. Seed yourself and a plan

`infra/prod-sql.sh` runs one statement in production as a one-off task (about a minute each). Your number goes into the task's description and CloudTrail, in your own AWS account; no row is printed. That is the one exception to the script's "never a phone number": it is your own, and nothing else in M6 can add a person. Double any apostrophe in your first name (`'D''Arcy'`), or the statement fails.

```
infra/prod-sql.sh "insert into people (phone, first_name, city, timezone, about) values ('$(k overlap-my-phone)', '<your first name>', 'Vancouver', 'America/Vancouver', 'Wants an easy evening run crew. New to Vancouver.')"
infra/prod-sql.sh "insert into plans (title, description, tags, city, timezone, venue, meet_point, starts_at) values ('5k run + coffee', 'An easy social 5k along the seawall, then coffee.', '{running,social}', 'Vancouver', 'America/Vancouver', 'Kits Beach', 'the Kits pool steps', date_trunc('day', now() - interval '7 hours', 'UTC') + interval '1 day 25 hours')"
```

Each prints `1 row(s)`.

The plan is at 6 pm Vancouver time on the day after you run the seed, so seed on the day you start the done-when run. To move it later: `infra/prod-sql.sh "update plans set starts_at = date_trunc('day', now() - interval '7 hours', 'UTC') + interval '1 day 25 hours' where title = '5k run + coffee'"`.

Hand-written SQL gives Vancouver times as UTC minus 7 hours, not `at time zone 'America/Vancouver'`: RDS's time zone data still has Vancouver on UTC-8 in winter, and the Worker and the worker use the current rules (UTC-7 all year), so a plan seeded for "6 pm" through Postgres was texted as 7 pm. The app's own code does no time zone maths in SQL.

## The done-when run (design 0001, M6)

Between 9 am and 9 pm Vancouver time; it takes two days.

1. Text the local number (Twilio console, Phone Numbers, Active numbers): "anyone up for a run tomorrow evening?". A reply arrives, saying something turned up and is being checked.
2. Find the pass and approve it:
   ```
   infra/prod-sql.sh "select id, status, fit from passes order by created_at desc limit 1"
   curl -sS -o /dev/null -w '%{http_code}\n' -X POST -H "Authorization: Bearer $(k overlap-admin-token)" https://overlap-agent.<your subdomain>.workers.dev/admin/passes/<the id>/approve   # 202
   ```
   The offer arrives.
3. Reply "yes!". "You're in" arrives, then the reminder.
4. Before step 5, merge any change under `packages/workers` (a comment will do) and let both workflows finish: the waiting workflow must survive the deploy.
5. The day after the plan, at 10 am, "How was yesterday's …?" arrives. Answer it; the thanks arrives.

**Checks:**

- `infra/prod-sql.sh "select direction, kind, status, provider_sid is not null as has_sid, created_at from messages order by created_at"`: every outbound row is `sent` with a sid.
- Temporal Cloud, namespace `overlap.k0v4f`: the workflow `pass-<the id>` is Completed, and its history spans the deploy in step 4.
- The workflow moved to step 4's build: passes are Auto-Upgrade (decision 0009), not pinned, so after that deploy the Worker Deployment `overlap-workers` shows step 4's commit as Current, and the workflow's page shows that commit as its deployment version [V, the owner looked on 2026-11-29]. The follow-up in step 5 arriving is the proof that the new build picked it up.
- No text's words in the logs: `aws logs tail /overlap/worker --since 3d` and `CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-deploy-token)" pnpm --filter @overlap/agent exec wrangler tail --env production` during a turn show ids, tools and token counts only.

## Before the second done-when run (design 0004, S5)

Who: the owner, once. Slice 2 needs four things in production that slice 1 didn't. The first three are in step 5 and may already be done; the check under each says.

1. **`OWNER_ALERT_TO`** on the agent Worker, and **`ADMIN_TOKEN`** on the web Worker (step 5). Check, names only:
   ```
   CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-deploy-token)" pnpm --filter @overlap/agent exec wrangler secret list --env production | jq -r '.[].name'
   CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-deploy-token)" pnpm --filter @overlap/web exec wrangler secret list --env production | jq -r '.[].name'
   ```
2. **Turnstile** (step 5): `TURNSTILE_SECRET` is in the first list above, and the real site key is merged in `packages/web/wrangler.jsonc`. With Cloudflare's test key still there, the production form shows a widget the real secret refuses, and every sign-up fails.
3. **A second number in `SEND_ONLY_TO`,** on both sides, or the second phone is never texted. Copy the second number in E.164 from a note, `keep overlap-second-phone`, then:
   ```
   printf '%s,%s' "$(k overlap-my-phone)" "$(k overlap-second-phone)" | CLOUDFLARE_API_TOKEN="$(k overlap-cloudflare-deploy-token)" pnpm --filter @overlap/agent exec wrangler secret put SEND_ONLY_TO --env production
   aws secretsmanager put-secret-value --secret-id overlap/worker --query VersionId --output text --secret-string "$(jq -n \
     --arg t "$(k overlap-temporal-app-api-key)" --arg s "$(k overlap-twilio-account-sid)" --arg a "$(k overlap-twilio-auth-token)" \
     --arg m "$(k overlap-twilio-messaging-service-sid)" --arg p "$(k overlap-my-phone),$(k overlap-second-phone)" \
     '{TEMPORAL_API_KEY: $t, TWILIO_ACCOUNT_SID: $s, TWILIO_AUTH_TOKEN: $a, TWILIO_MESSAGING_SERVICE_SID: $m, SEND_ONLY_TO: $p}')"
   aws ecs update-service --cluster overlap --service overlap-worker --force-new-deployment --query 'service.deployments[0].rolloutState' --output text
   ```
   The Worker's secret takes effect at once. The worker task reads its secret only when it starts, which is what the last line is for [I]; wait for "Is the worker up?" to print `1` and `COMPLETED`.
4. **The second number verified in Twilio,** while the account is a trial: console, Phone Numbers, Verified Caller IDs. A trial account texts only verified numbers.

## The done-when run (design 0004, S5)

Who: the owner, with two phones, between 9 am and 9 pm Vancouver time. It takes under an hour. Phone A is your own (seeded in step 9); phone B is the second number. Do it on a day the seeded plan is still to come: step 9's `update plans` line moves it to tomorrow at 6 pm.

1. **Sign up phone B** at `https://overlap-web.<your subdomain>.workers.dev/signup`: tick "Someone to go with", leave who you'd be paired with at anyone, tick both boxes. "Reply YES to confirm" arrives on phone B; reply YES.
2. **Both ask for the same plan.** From each phone: "anyone up for a run tomorrow evening?". In the inbox (the same site, `/`), approve both passes. Each phone gets the offer; reply "yes" on each and "You're in" arrives.
3. **Phone A asks for company:** "is anyone else going that I could walk in with?". The inbox shows one introduction; approve it.
4. **Each phone gets the question,** with no name in it. Reply "yes" on each. The first yes gets "Got it. I'll text you as soon as I know."; after the second, each phone gets the other's first name and the meeting point.
5. **Phone B texts "REPORT",** then "1", then the number beside phone A's first name. The inbox shows the report with who it is about already picked. Phone A gets nothing.
6. **Either phone texts "I feel unsafe".** The fixed reply arrives on that phone, and "A report is waiting for you." on your own.

**Checks** (no text's words and no number in any of them):

- `infra/prod-sql.sh "select status, asker_yes, other_yes, approved_at is not null as approved from intros order by created_at desc limit 1"`: `introduced`, both true, approved.
- `infra/prod-sql.sh "select count(*) from blocks"`: 1 more than before step 5.
- `infra/prod-sql.sh "select kind, about_person_id is not null as picked, handled_at is not null as handled from reports order by created_at desc limit 2"`: `felt_unsafe` unpicked, and step 5's category picked; neither handled.
- `infra/prod-sql.sh "select kind, status, provider_sid is not null as has_sid from messages where direction = 'out' and created_at > now() - interval '2 hours' order by created_at"`: every row is `sent` with a sid.
- Temporal Cloud: the workflow `intro-<its id>` is Completed.

Then mark both reports handled in the inbox. The two numbers stay kept apart, so the run can't be repeated with the same pair; to repeat it, undo the pick first ("A wrong pick", below) and delete the report by hand.

**The tag,** once the run passes and the last pull request of the slice is merged:

```
git switch main && git pull
git tag -a v0.2.0 -m "v0.2.0: safe before the first member (design 0004)"
git push origin v0.2.0
gh release create v0.2.0 --title "v0.2.0: safe before the first member" --generate-notes
```

## The done-when run (design 0005, F5)

Who: the owner, from your own phone and the inbox, between 9 am and 9 pm Vancouver time. It takes about an hour, and the standing ask's text may wait for the next texting hour. First: at least one source added (Sources, above), and "The forwarded link" done.

1. **Approve a source.** In Sources, read its plans, switch off any that's wrong, then Approve.
2. **Ask for Saturday and pick an option.** Text "anything to do saturday?". Up to three options arrive in one text, each from an approved source or a plan you approved. Reply with a number: "You're in" arrives, with the link to forward.
3. **Keep a standing ask and get its text after an import.** Text "tell me whenever there's a <kind> night", with a word your sources' coming plans carry (or add a plan by hand with that word in its title, in the next 14 days). The reply says it will text you. Trigger `import-daily` (Sources, above, step 2). Within texting hours one text arrives: the plan, "You asked me to tell you about <words>.", and the stop line. Trigger it again: nothing more for that ask this week.
4. **Read the day's offers and switch one off.** In the inbox, the daily read lists what went out from sources in the last day without a person reading it first: step 2's option, and step 3's match if its plan came from a source (a plan you added by hand was read by you, so it isn't listed). Switch one plan off; its unanswered offers close and nobody is told.
5. **Forward a link and open it.** Open step 2's link in a private window: the plan's title, time and place, a listing link if it has one, and how to join. Nothing about you.

**Checks** (no text's words and no number in any of them):

- `infra/prod-sql.sh "select status, option_no, asked from passes where created_at > now() - interval '2 hours' order by created_at"`: step 2's pick `accepted` with its number, the others `expired` or `sent`; step 3's match `sent`, asked, with no number.
- `infra/prod-sql.sh "select status, last_sent_at is not null as sent from standing_asks order by created_at desc limit 1"`: `active`, sent.
- `infra/prod-sql.sh "select kind, status, provider_sid is not null as has_sid from messages where direction = 'out' and created_at > now() - interval '2 hours' order by created_at"`: every row is `sent` with a sid.
- Temporal Cloud: the `ImportWorkflow` runs say `1 standing asks`, then `0 standing asks`.

**The tag,** once the run passes and the last pull request of the slice is merged:

```
git switch main && git pull
git tag -a v0.3.0 -m "v0.3.0: ask, and it finds the thing (design 0005)"
git push origin v0.3.0
gh release create v0.3.0 --title "v0.3.0: ask, and it finds the thing" --generate-notes
```

## Is the worker up?

There are no alarms yet (left out of M6). Two looks:

- `aws ecs describe-services --cluster overlap --services overlap-worker --query 'services[0].[runningCount, deployments[0].rolloutState]'` prints `1` and `COMPLETED`.
- Temporal Cloud, the `overlap` task queue: one poller, seen in the last minute. With none, passes wait and nothing is lost; they continue when a worker returns.

## After a report (decision 0024)

Who: the owner, in the inbox (`https://overlap-web.<your subdomain>.workers.dev`), the same day for "felt unsafe". A report protects at once and punishes nothing by itself: everything below is a person's decision, made after reading it.

1. **Read it.** Open the report: the member's texts from a day either side, how many reports they have made, and who else said yes to their recent plans, each with the reports already about them.
2. **Say who it was about,** if the texts make it clear. That records the block: the two are never offered the same plan again, and nobody is told. If it isn't clear, leave it unpicked.
3. **Decide what else, if anything.** The steps go up in order; skip none without a reason you'd be willing to write down.

| Step | When | How |
| --- | --- | --- |
| A note | One report, nothing in the texts to go on | Nothing more: the report stays in the database and counts next to that person's name on later reports |
| A warning | A second report about the same person, or one with texts that show it | A person tells them, in their own words. **Not built:** there is no route for a hand-written text yet (see below) |
| A pause | Harassment, or "felt unsafe" with anything behind it, while you look further | `infra/prod-sql.sh "update people set status = 'paused', updated_at = now() where id = '<their id>'"`. They get no passes and no held reply can be sent to them; nothing tells them. Undo with `status = 'active'` |
| A removal | Confirmed harm, or a warning ignored | **Not built:** there is no removed status (see below). Until there is, a pause that stays |

4. **Mark handled** once you've followed up. The report leaves the inbox and can't be changed after.

An appeal: a removed or paused member who asks is answered by a person, who reads the report again; undoing a pause is the line above.

**A wrong pick.** The page shows who was picked. To undo it before marking handled (ids are on the report's page; each prints `1 row(s)`):

```
infra/prod-sql.sh "delete from blocks where report_id = '<report id>'"
infra/prod-sql.sh "update reports set about_person_id = null, plan_id = null where id = '<report id>' and handled_at is null"
```

**Not built yet, and needed before the first real member:** a way for the owner to send a hand-written text (the warning, and the answer to "felt unsafe"), a `removed` status that `START` can't undo, deleting a member as the privacy page describes it ([0021](../docs/decisions/0021-member-deletion.md)), and overlap's mailing address (`ADDRESS` in `packages/web/src/app/site.tsx`, [0023](../docs/decisions/0023-texting-in-canada.md)). Today overlap texts only the owner's numbers, so none of these can come up.

A member who asks what overlap holds about them, or for a correction, is answered by a person, by hand: the privacy page promises it and there is no code for it.

## Sources (design 0005, sections 4 and 5)

Who: the owner, in the inbox (`https://overlap-web.<your subdomain>.workers.dev/sources`). A source is one named feed, iCal or the library's own (BiblioCommons), approved once by a person (decision 0036). The worker reads every source that isn't off each day at 5 am Vancouver time, and adds or updates its coming plans.

**Which feeds first is the owner's call.** The ones read so far are in [research note 21](../research/21-the-first-feeds.md): the Roundhouse community centre (`https://www.roundhouse.ca/events/?ical=1`), Luma's Vancouver page and single Luma calendars (`https://api.lu.ma/ics/get?entity=...`, copied from "Add to calendar" on the page). The library's events feed (`https://gateway.bibliocommons.com/v2/libraries/vpl/rss/events`) is read page by page with its own reader; the form knows it by its address. Luma's terms were read by keyword only, and a lawyer's read is open (design 0005, section 11). The city publishes no feed a script can read.

**What a source's status does.** A plan you switched off, and every plan of a source that is off, is never found. A plan from a `proposed` source is found, and its pass waits in the inbox. A plan from an `approved` source, or one you approved yourself, goes out at once when a member asks: up to three in one text, written by the server from the plans' own facts (design 0005, section 6). Only your phone is texted while `SEND_ONLY_TO` holds.

### Add a source and see its plans

1. **Add it.** Under "Add a source": a name, the feed's https address, the city and the time zone (for times that carry none). It starts as `proposed`: imported, and each plan waits for a person.
2. **Read it now,** not at 5 am. Temporal Cloud, namespace `overlap.k0v4f`, Schedules, `import-daily`, then Trigger [I: the button's name]. One `ImportWorkflow` runs, with one activity per source; it takes seconds.
3. **Look.** Reload Sources: the source says "last read" with a time and how many plans are to come. Open it to see them, each with its listing link. A failed read shows its error there; the next day's read tries again.
4. **Read the plans before approving.** Switch off any that is private, not welcoming, or wrong for overlap. Approving is recorded once, as `owner`, and from then on the source's plans answer a member at once.

**Switching off** a plan or a whole source hides it and closes the offers nobody has answered: their workflows are cancelled and nobody is told. A member who already said yes is yours to text. If the button says someone said yes while it closed, text them too. A source that is off stays off: it isn't read, can't be approved, and there is no button to turn it back on.

**What to watch.** A feed's address can change without notice (Luma's aren't a documented API): the last error says so. The same event on two feeds becomes two plans; switch one off.

## The forwarded link (design 0005, section 8)

Who: the owner, once. After a yes, the "You're in" text offers a link a member can send a friend: `https://overlap-web.<your subdomain>.workers.dev/p/<token>`, showing the plan's facts and how to join. The worker needs the web Worker's address for it; until then the text goes without the link.

1. Add `web_url = "https://overlap-web.<your subdomain>.workers.dev"` to `infra/terraform.tfvars` (no trailing slash).
2. `plan` (only `aws_ecs_task_definition.worker` is replaced, with `WEB_URL`) and `apply`. The service ignores Terraform's task definition (`workers-deploy.yml` owns rollouts), so nothing restarts yet.
3. Check that Deploy is green on main's head (`gh run list --workflow deploy.yml --branch main --limit 1`). If main's head changed only docs, Deploy skipped it and ECR has no image for it: run `gh workflow run deploy.yml --ref main` and wait for it to go green. The Workers deploy it triggers will say the worker's code is unchanged and stop, which is expected.
4. Run `gh workflow run workers-deploy.yml --ref main`. It registers the newest task definition (Terraform's, with `WEB_URL`) with the image of main's head, not the image running now, and rolls the service. The next yes carries the link.

The link works only while the pass is accepted: a "this plan is over" page after the plan, and not found after a STOP.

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
| `wrangler hyperdrive create` can't reach the database | The tunnel isn't healthy, or the database's security group doesn't let the tunnel's in | Step 1's check; `aws logs tail /overlap/tunnel --since 10m` |
| `prod-sql.sh` says `overlap-migrate has the placeholder image` | A Terraform apply replaced the migrations task definition, so its latest revision has no real image | Run **Deploy** (`gh workflow run Deploy`); it registers the task with the commit's image |
| The tunnel task keeps restarting | `overlap/tunnel` is empty or holds the wrong token | Step 1 again, then `aws ecs update-service --cluster overlap --service overlap-tunnel --force-new-deployment` |
| Twilio's webhook gets `403` | The URL in Twilio differs from the one called, or the Worker's `TWILIO_AUTH_TOKEN` is another account's | Step 8's exact URL; step 5 again |
| A text is saved as `queued` or `dry_run` and never arrives | `SEND_MODE` isn't `live` on that side, or your number isn't in `SEND_ONLY_TO` (the log says `not on SEND_ONLY_TO`) | Step 5 |
| `k: command not found`, `ClusterNotFoundException`, a Cloudflare API `404`, or lengths of 0 | A new terminal: no helpers, another AWS account, an empty `CLOUDFLARE_ACCOUNT_ID` | `source infra/terminal.sh` |
| `keep` saves a few dozen characters and wrangler says `Invalid format for Authorization header` | The clipboard held the pasted command, not the token; or the Keychain name is misspelled, so `k` returns nothing | Copy the token last and type the `keep` line; check the name and the length (a Cloudflare token is 53) |
| Deploy's agent job: `You need a workers.dev subdomain` (code 10063) | The account has never opened Workers | Open Workers & Pages in the dashboard once (it makes the subdomain), then rerun the failed job |
| The worker task restarts with `NativeCertsNotFound` | The image has no CA certificates, so it can't verify Temporal Cloud's certificate | Fixed in the Dockerfile (`ca-certificates`); keep that line when changing the base image |
| Workers deploy: `Rollout didn't complete ... IN_PROGRESS` | ECS hadn't marked the rollout yet | Fixed: the step waits up to 5 minutes. If it still says so, read `/overlap/worker` for why the task doesn't stay up |
| The agent says nothing is on, with a seeded plan | The plan's `starts_at` has passed: the seed's "tomorrow" was a day or more ago | The `update plans` line under step 9, then ask again |
| A Cloudflare build fails on every push, or `overlap-agent` suddenly runs the dev config | Workers Builds (Cloudflare's GitHub link) is connected; only `deploy.yml` deploys | Dashboard, Workers & Pages, the project, Settings, Builds: Disconnect. Delete the empty Worker it made |
| Every text begins `Sent from your Twilio trial account` | The Twilio account is a trial; it also texts only verified numbers | Upgrade the account before the first real member |
| A workflow fails with a value that looks like `<...>` | A variable was set to placeholder text | `gh variable list`, then `gh variable set NAME --body <the real value>` |
| No `import-daily` in Temporal Cloud's Schedules | The worker couldn't create it when it started (`/overlap/worker` says `couldn't create the import-daily schedule`), for example a key without write on the namespace | Fix what the log says, then restart the worker: `aws ecs update-service --cluster overlap --service overlap-worker --force-new-deployment`. It creates the Schedule on start |
| A source says `the feed answered 403` (or another status) | The site refuses the worker, or the address moved | Open the address in a browser; if it moved, switch the source off and add the new address |
