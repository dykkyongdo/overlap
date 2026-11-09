# 01 Deploy pipeline for Cloudflare, Temporal and Fargate

- **Date:** 2026-11-09
- **Question:** How should CI, previews and deploys work on overlap's stack (Cloudflare Workers and Durable Objects, Temporal Cloud, workers on ECS Fargate, RDS), and what rules belong around them?
- **Labels:** the patterns below are our design inferences **[I]** unless marked. Tool behaviour has not been re-checked against current docs **[S]**.

## Workflows a stack like this needs

| Workflow | Trigger | What it does |
| --- | --- | --- |
| Checks | Every PR and push to `main` | Lint, type check, test, build. A required check |
| Cloudflare deploy | Push to `main` | `wrangler deploy` for each Worker, in the order their service bindings need |
| Preview | Push to `preview/<name>` | `wrangler versions upload --preview-alias <name>` for the web Worker. Production traffic doesn't move. The URL goes in the run summary [S] |
| Worker deploy | Push to `main` touching worker code | Build an ARM64 image, push to ECR tagged with the commit SHA, register a task definition, roll ECS, promote the build in Temporal |
| Infra plan | PR touching `infra/` | `terraform plan`, posted to the PR. Apply stays manual |

## Patterns

1. **A header comment says why.** Every workflow opens with what it deploys, where, in which order and why, linking to the decision behind it.
2. **Concurrency without cancelling.** Production deploys use one concurrency group with `cancel-in-progress: false`, so a newer push waits and a deploy is never left half-done. Previews can cancel.
3. **Check secrets first.** Fail fast with a clear `::error::` if a required token, such as `CLOUDFLARE_API_TOKEN`, is empty.
4. **Deploy order follows the bindings.** A service binding's target has to exist before the Worker that binds to it [S]. If two Workers bind each other, the first deploy needs a stub. Detect the first run through the Cloudflare API, so it's safe to re-run.
5. **Previews only for stateless Workers.** A Worker with Durable Object migrations needs `wrangler deploy` and can't be preview-uploaded [S]. Keep the member Durable Objects in their own Worker, so the web Worker stays stateless and can have previews. Put previews behind Cloudflare Access, and delete preview branches after merge to save cost.
6. **AWS through OIDC, with no stored keys.** The deploy role trusts only this repo on `refs/heads/main`. Its rights are narrow: push to one ECR repo, register task definitions, update one service, read one secret.
7. **One immutable image per commit.** Tag images with the commit SHA and skip the push if the tag exists, so re-runs are safe. Build ARM64 under QEMU on a free x86 runner (slower, but no paid runner).
8. **Terraform and CI share ownership deliberately.** Terraform owns env, secrets, size and desired count, and ignores the service's task definition. The workflow owns only the image: it copies the latest revision and swaps the image, so the two never undo each other.
9. **"Stable" isn't the same as "deployed".** After `aws ecs wait services-stable`, check that the service really is on the new task definition with rollout `COMPLETED`. A circuit-breaker rollback also ends "stable" [S].
10. **Promote in Temporal automatically.** With Worker Versioning, new runs go to the deployment's current version. If promoting a new build is a manual step and someone forgets it, new runs route to a version with no worker and hang. Promote in the workflow, read it back, and fail the run on any mismatch.
11. **Mask secrets.** Read keys from AWS Secrets Manager inside the step that needs them, and run `::add-mask::` before anything could print them.
12. **Run summaries.** Each workflow writes what it did (URL, image, task definition, promotion) to `$GITHUB_STEP_SUMMARY`.

## Rules around the workflows

- Only the deploy workflows deploy production. Never deploy from a laptop or a branch.
- Pushing `main` deploys, so agents ask first. Pushing `preview/*` is fine.
- **Terraform is never applied from CI.** A person applies it. Bootstrap the state bucket once by hand, and create the ECS service with `desired_count = 0` until an image exists.
- Keep a deploy runbook: an ordered checklist where each step says who does it (owner, agent or Actions).
- Secrets come only from Secrets Manager or Cloudflare secrets, and are never echoed, logged or committed. Report any exposure at once ("KEY EXPOSED: <which key>, <where>") and rotate the key.

## Specific to overlap

- **Migrations.** RDS sits in a private subnet, so GitHub runners can't reach it directly [I]. Options: a one-off ECS task that runs migrations before the rollout, migrations at worker startup, or a bastion.
- **Plan on PRs.** Infra changes get reviewed as a plan, not only as code.

## Fed into

[0013](../docs/decisions/0013-ci-cd-workflows.md) (Accepted 2026-11-09).
