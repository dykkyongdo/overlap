# overlap: setup and test guide

Oct 14, 2026 · Kolya

About an hour of setup gets the live site saving sign-ups, matching with Claude and texting real people. You can test the whole flow before texting is set up: until Twilio is connected, every text is saved in the admin instead of being sent.

Your site: [overlap-ebon.vercel.app](https://overlap-ebon.vercel.app) · your admin: [overlap-ebon.vercel.app/admin](https://overlap-ebon.vercel.app/admin) · your Vercel project: [vercel.com/dykkyongdos-projects/overlap](https://vercel.com/dykkyongdos-projects/overlap)

## Before you start

You need three accounts besides Vercel. Only the database is required to test; the other two can come later.

| Account | What it turns on | Cost | Until you add it |
| --- | --- | --- | --- |
| Neon (through Vercel) | Saves sign-ups, plans and passes | Free plan to start | The sign-up form errors and nothing is saved |
| Claude Console | Claude reads profiles against each plan and reads free-text replies | Pay per use: Sonnet 5.5 is $2 in / $10 out per million tokens, so a pilot's matching is likely a few dollars a month (estimate) | Matching uses simple keywords; free-text replies wait in your inbox |
| Twilio | Real texts to and from members | $1.15 a month for a Canadian number, plus about 1.5¢ per text sent (Twilio's fee plus the carrier's) ([Canada SMS pricing](https://www.twilio.com/en-us/sms/pricing/ca)) | Texts are saved in the admin, not sent |

The three keys you'll create are secret. Paste them only into Vercel, never into a chat or a document.

The app lives in `packages/app/`, so in Vercel → Settings → Build and Deployment, set **Root Directory** to `packages/app`.

## Step 1: Connect the database (10 minutes)

1. Open [Neon on the Vercel Marketplace](https://vercel.com/marketplace/neon) and click **Install**. (Or, in your project, open the **Storage** tab and create a Neon database there.)
2. Choose **Create New Neon Account**, then **Continue**, and accept the terms.
3. Pick the **Free** plan and a US West region (Oregon, us-west-2), which is closest to where the site runs. Name the database `overlap`.
4. On the database's page, click **Connect Project**, choose **overlap**, tick **Production**, **Preview** and **Development**, then **Connect**.
5. Check it worked: in [Settings → Environment Variables](https://vercel.com/dykkyongdos-projects/overlap/settings/environment-variables) you should now see `DATABASE_URL` and a few `PG...` and `POSTGRES_...` variables.

You don't need to create any tables. The app makes them the first time it runs.

## Step 2: Set the admin password and site address (5 minutes)

Open [Settings → Environment Variables](https://vercel.com/dykkyongdos-projects/overlap/settings/environment-variables). For each one, type the name, paste the value, tick **Production** and **Preview**, and click **Save**.

| Name | Value | Why |
| --- | --- | --- |
| `ADMIN_PASSWORD` | A long password only you know | The admin stays locked in production until this is set |
| `APP_URL` | `https://overlap-ebon.vercel.app` | Used in pass links, and to check that incoming texts really come from Twilio |

`SESSION_SECRET` and `CRON_SECRET` are already there. Leave them as they are.

## Step 3: Turn on Claude matching (5 minutes)

1. Sign in or sign up at [platform.claude.com](https://platform.claude.com).
2. Add a payment method or a little credit under **Billing**. Calls to Claude won't go through without it.
3. Open [API keys](https://platform.claude.com/settings/keys), click **Create key**, name it `overlap`, and click create.
4. Copy the key straight away. It starts with `sk-ant-` and is shown only once.
5. In [Vercel's Environment Variables](https://vercel.com/dykkyongdos-projects/overlap/settings/environment-variables), add `ANTHROPIC_API_KEY` with the key as its value, for **Production** and **Preview**.

The app uses Claude Sonnet 5.5 (`claude-sonnet-5-5`) unless you set `ANTHROPIC_MODEL`. You don't need to set it.

## Step 4: Real texts with Twilio (20 minutes, plus any wait for a number)

Do the test in the next sections before this step if you like. Once Twilio is live in production, the admin's "Pretend to be them" tool switches off.

1. Sign up at [twilio.com/try-twilio](https://www.twilio.com/try-twilio). Your own mobile is verified during sign-up.
2. A free trial can only text numbers you've verified (up to 5). That's enough to test with yourself and a couple of friends. Add theirs under **Phone Numbers → Manage → Verified Caller IDs**.
3. To text real members, upgrade the account (add billing). Then go to **Phone Numbers → Manage → Buy a number**, choose **Canada**, tick **SMS**, search a Vancouver area code (604, 778 or 236) and buy one.
4. On the [Twilio Console](https://console.twilio.com) home page, under **Account Info**, copy the **Account SID** and **Auth Token**.
5. In [Vercel's Environment Variables](https://vercel.com/dykkyongdos-projects/overlap/settings/environment-variables), add these three for **Production** and **Preview**:

| Name | Value |
| --- | --- |
| `TWILIO_ACCOUNT_SID` | Starts with `AC` |
| `TWILIO_AUTH_TOKEN` | The token next to it |
| `TWILIO_FROM_NUMBER` | Your Twilio number with + and country code, like `+16045551234` |

6. Point replies at overlap: **Phone Numbers → Manage → Active numbers**, click your number, scroll to **Messaging Configuration**. Under **A message comes in**, choose **Webhook**, enter `https://overlap-ebon.vercel.app/api/twilio/inbound`, set **HTTP POST**, and click **Save configuration**.

Before you text strangers:

- A Canadian local number needs no registration under [Twilio's Canada SMS guidelines](https://www.twilio.com/en-us/guidelines/ca/sms). Canadian carriers do filter app-sent texts strictly, so Twilio recommends a verified toll-free number for the best delivery. That takes longer to set up, so start with a local number for the Vancouver pilot.
- Texting US numbers is different: US carriers block texts from unregistered numbers. Before adding US members, you'd need a registered US number (A2P 10DLC) or a verified toll-free number.
- STOP and HELP replies are handled for you. Twilio answers them, and overlap stops texting anyone who replies STOP.
- In Twilio's **Advanced Opt-Out** settings, remove **YES** from the opt-in keywords (people reply YES to passes) and write your HELP reply.

## Step 5: Redeploy and check (5 minutes)

New variables only take effect after a redeploy. Do this after Step 2, and again after each later step.

1. Open [Deployments](https://vercel.com/dykkyongdos-projects/overlap/deployments), click **⋯** on the top one, choose **Redeploy**, and confirm. Or just tell Claude "redeploy".
2. After about a minute, open [overlap-ebon.vercel.app/admin](https://overlap-ebon.vercel.app/admin) and sign in with your `ADMIN_PASSWORD`.
3. Open **Setup**. A green tick means that part is working:

| Line on Setup | What you want to see |
| --- | --- |
| Database | Postgres |
| Matching | Claude (claude-sonnet-5-5) |
| Admin password | set |
| Texts | "dry run" until Step 4, then "live via Twilio" |
| Daily jobs | ticked (CRON\_SECRET is already set) |
| Public address | https://overlap-ebon.vercel.app |

## Test it on yourself

Run Part A as soon as the database and admin password are in (Steps 1, 2 and 5). It takes about 20 minutes and needs no phone. Run Part B once Twilio is connected.

### Part A: the whole flow, inside the admin

1. **Sign up as a member.** On your phone, open [overlap-ebon.vercel.app](https://overlap-ebon.vercel.app) and scroll to **Meet your agent**. Pick a few interests, write a sentence in your own words, set the city to **Vancouver**, add your name and mobile, tick the consent box, and tap **Send it to my agent**. You should see "You're in, \[your name\]."
2. **Find yourself in the admin.** Admin → **People** → your name. Under **Texts** you'll see the welcome text, saved instead of sent.
3. **Add a plan.** Admin → **Events** → **New event**. For example: "Thursday 5k + coffee", tags Running and Coffee walks, starting tomorrow at 6:30 pm, at Kits Beach, city **Vancouver**, 8 spots for new people, and your own name as host. Save it. Plans you add here go live straight away.
4. **Let your agent find people.** On the plan's page, click **Find people**. It can take up to 20 seconds. You should appear with a one-line reason. Edit the reason if you like, keep yourself ticked, and click **Send passes to everyone ticked**.
5. **Open your pass.** People → you → **Texts** now shows the pass. Copy its link into your phone's browser, then tap **I'm in**. Try turning walk-in-together on and off.
6. **Reply like a member.** On your People page, use **Pretend to be them**: type `PASS` and click **Simulate text**, then `IN`, then something in your own words, like "can I bring a friend?" Free-text replies appear in **Inbox** with Claude's summary and a suggested reply for you to send or edit.
7. **The day-before reminder.** Between 9 am and 9 pm, go to **Setup** and click **Run daily jobs now**. A reminder for tomorrow's plan appears in your texts.
8. **The day-after question.** Edit the plan and move its start to yesterday, then click **Run daily jobs now** again. You'll get "How was it?" Simulate `1`, then `AGAIN`.
9. **Check the numbers.** The admin **Dashboard** should now count you as said yes and loved it.

To test walking in together, you need a second member, such as a friend who's OK with you using their number. Both of you accept the same plan with walk-in-together on. Then, on the plan's page under **Walk in together**, click **Pair them up now**. Do this before step 8, because passes can't be answered once a plan has started.

### Part B: with real texts

1. After Step 4 and a redeploy, sign up again on the site with your own number. The welcome text should arrive on your phone.
2. Add a new plan for tomorrow, click **Find people**, and send yourself the pass. It arrives as a real text.
3. Reply `IN` by text. You should get a confirmation, and the plan's page shows you as accepted.
4. Text something in your own words and check that it lands in **Inbox**.
5. Text `STOP`, then `START`. Your status on the People page should go to stopped, then back to active.

On a Twilio trial, this works only for numbers you've verified in Twilio.

## What to measure in the pilot

- **Came back** (went to a second plan): aim for 40%+ of people who went once.
- **Said yes** to passes, **showed up** after saying yes, **loved it**.
- Read every "Not this one" reason and every free-text reply: that's where the next version comes from.

## Running it without hosts

It already works without outside hosts: you can be the host. Plans you add under Admin → **Events** → **New event** go live straight away, and the public host form is optional. Members get the same pass either way.

Three ways to fill the calendar for the pilot:

1. **Host a few simple, repeating plans yourself.** For example, a Thursday 5k + coffee at Kits, a games night at a café, or a Sunday walk. Put your own name as host. Repeating plans are what the came-back number measures.
2. **Add public drop-in events that already exist.** Free run clubs, board-game café nights and library meetups all work. Use the real organiser's name as host, only add events that welcome drop-ins, and let the organiser know new people are coming.
3. **Let the agent start groups (not built yet).** The agent would notice, say, five members near Kits who all want a slow Sunday run, propose a time and place, and send you the group to approve before any texts go out. This is the first "Where this is going" idea, and it's the next thing to build.

## If something goes wrong

| What you see | Likely cause | Fix |
| --- | --- | --- |
| Sign-up shows an error | No database yet | Step 1, then redeploy |
| Admin won't let you in | Password not set, or set but not redeployed | Step 2, then redeploy |
| Setup says "Matching: simple keywords" | Claude key missing, or no credit | Step 3: check the key and Billing, then redeploy |
| **Find people** finds nobody | The member's city doesn't match the plan's, they already got 2 passes this week, or they're paused | Match the city spelling; check the member's status on People |
| Texts don't arrive | Still in dry run, or a trial account texting an unverified number | Check Setup; verify the number in Twilio; look in Twilio's **Monitor → Logs → Messaging** |
| Replies by text don't show up | Webhook URL wrong, not POST, or `APP_URL` doesn't match the site address | Recheck Step 4 item 6 and Step 2 |
| No reminder or follow-up | Outside 9 am–9 pm in the plan's time zone, or the plan isn't tomorrow (reminder) or in the last 4 days (follow-up) | Run daily jobs again later, or adjust the plan's date |
| Twilio error 30034 | Texting a US number from an unregistered number | US members need a registered US or toll-free number |

Sources: [Neon's guide to the Vercel integration](https://neon.com/docs/guides/vercel-managed-integration) · [Neon on the Vercel Marketplace](https://vercel.com/marketplace/neon) · [Create an API key (Claude)](https://platform.claude.com/docs/en/get-api-key) · [Claude models and prices](https://platform.claude.com/docs/en/models/overview) · [Twilio Canada SMS guidelines](https://www.twilio.com/en-us/guidelines/ca/sms) · [Twilio Canada SMS pricing](https://www.twilio.com/en-us/sms/pricing/ca) · [Twilio free trial limits](https://www.twilio.com/docs/messaging/guides/how-to-use-your-free-trial-account)
