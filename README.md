English | [Español](READMEspanish.md)

<p align="center">
  <img src="public/logo.svg" alt="Zulemom Care" width="300">
</p>

<h3 align="center">Caring together for those who cared for us.</h3>

<p align="center">
  <a href="https://main.d146fhslf32hq0.amplifyapp.com"><strong>Open the app</strong></a> ·
  <a href="#try-it">Test accounts</a> ·
  <a href="docs/VIDEO_GUION.md">Video script</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a>
</p>

# Zulemom Care

My mom is 86. She can barely see and no longer gets out of bed. Several of us take care of her, and we don't live in
the same house. Every day the same questions came up in different chats: *did she take her pill? who turned her? did
she eat?* The answers came late, or never.

**Zulemom Care** is the app we built for her: one place where the caregiver logs care in seconds, the family sees the
whole day from anywhere and only gets alerts when something needs them, and Zulemom has a tablet made for her eyes.

AWS **"Amplify Your Ideas"** hackathon · **#social-good** · built with **AWS Amplify Gen 2** and **Kiro**, using the
Amplify skill from the AWS Agent Toolkit ([proof](docs/AGENT_TOOLKIT_PROOF.md)).

<p align="center">
  <img src="docs/screenshots/tablet-photos.png" alt="Zulemom's tablet showing a family photo with the time, the date and a large caption" width="720">
</p>

## What it does

**For Zulemom: her tablet** (`/zulemom`)
- Huge type and giant buttons, yellow on black for low vision. Nothing else on screen.
- At each medication time it **asks her out loud** whether she took her pill, and she answers by voice or with one button.
- **URGENCY button:** a 5-second countdown to cancel, then the family gets a text message.
- **Family photos as a screensaver:** when nobody is using the tablet, family photos fill the screen with the time,
  the day and a large caption ("Sofi, your granddaughter"). One tap dismisses them. They never cover a pill question,
  a call or the urgency button.
- **Pill organizer:** if the family uses a weekly pill box (one color per day; morning, afternoon, night), the pill
  question says which box and compartment ("your afternoon pills, in Thursday's box"). There is a printable filling guide.
- **Family news:** birthdays and news the family or the caregiver write ("Today is Fernanda's thesis defense"). The tablet
  and Alexa tell her once, at her first interaction after 11:30, and repeat them when she asks "what's new?".
- Voice messages from her grandchildren, audiobooks and TV routines through Alexa.

**For the caregiver** (phone)
- Logs doses, blood pressure, meals, fluids, sleep, bathroom and repositioning in one or two taps.
- **Bed care:** repositioning every 2 or 3 hours (per her doctor). After that the app flags it in red, to prevent bedsores.

**For the family** (anywhere)
- **Today** dashboard: what's due now, what's late, and how the day is going.
- **Daily email at 8 p.m.** with a summary written by Amazon Bedrock (Nova Lite), and **text alerts** only when
  something is urgent or needs a decision.
- **Insights:** trends in blood pressure, weight, sleep, meals and bathroom habits, with rule-based observations.
  It guides; **it does not diagnose**.
- **Family photos and voices:** everyone uploads from their phone.

## Responsible by design

- **Only the care circle sees the data.** Every record carries its circle's member lists, and AppSync enforces them,
  not just the UI ([authorization model](docs/ARCHITECTURE.md)).
- **One admin per circle** (whoever registered the person). Only the admin opens Settings and invites people; invites
  create the Cognito account and send a branded email with a temporary password.
- **No diagnosis.** Insights use fixed, reviewed rules (no AI) and always point to the doctor ([docs/ANALISIS.md](docs/ANALISIS.md)).
- **Privacy:** photos are resized and **stripped of their GPS location** before upload; files live in S3 and are only
  shown through short-lived signed URLs after a membership check.
- **Never in the way:** the screensaver, alerts and quiet hours are designed so the important thing is always visible.
- **Spanish and English**, following each person's browser.

<p align="center">
  <img src="docs/screenshots/today.png" alt="Today dashboard: Up next, medications, blood pressure, position, meals, fluids and mood" width="49%">
  <img src="docs/screenshots/tablet-pill.png" alt="Zulemom's tablet asking about her pill in giant letters" width="49%">
  <img src="docs/screenshots/settings.png" alt="Settings for the circle admin, split into sections with icons" width="49%">
  <img src="docs/screenshots/sign-in.png" alt="Branded sign-in page" width="49%">
</p>

<a id="try-it"></a>
## Try it

**Live app:** https://main.d146fhslf32hq0.amplifyapp.com (AWS region `us-east-1`)

| Account | Role | What you'll see |
|---|---|---|
| `user-family@aroundk8s.com` | Family, circle admin | Today, Family, Medications, Insights, Settings, the tablet |
| `user-caregiver@aroundk8s.com` | Caregiver | Today and quick logging; no Settings |

The password is provided in the submission form (it is not published here). Both accounts come with 30 days of
sample data for "Zulemom", and their notifications are off, so pressing URGENCY does not text anyone.

**Without an account:** `npm ci && npm run dev:demo` runs every screen with sample data in the browser, no AWS needed
([docs/DEMO.md](docs/DEMO.md)).

## How it's built

<p align="center"><em>React + Vite + TypeScript · AWS Amplify Gen 2 · us-east-1</em></p>

| Piece | AWS service | Used for |
|---|---|---|
| Hosting | Amplify Hosting | Build and deploy from `main` on every merge |
| Sign-in | Amazon Cognito | Email sign-in, `FAMILY` / `CAREGIVER` groups, invitations; branded emails sent through SES |
| Data | AWS AppSync + DynamoDB | 22 models with per-record member lists and field-level rules |
| Files | Amazon S3 | Family photos and voices, prescriptions; one folder per identity |
| Logic | AWS Lambda (14 functions) | Dose checks, voice brain, invitations, daily report, alerts, media URLs, removal |
| AI | Amazon Bedrock (Nova Lite) | Daily summary and prescription reading |
| Voice | Amazon Polly | Spanish (es-MX) neural voice for the tablet |
| Email / SMS | Amazon SES, AWS End User Messaging SMS | Daily report, invitations, alerts |
| Schedules | Amazon EventBridge Scheduler | Daily report at 8 p.m. Mexico City time |

Details: [architecture and authorization](docs/ARCHITECTURE.md), [notifications](docs/NOTIFICATIONS.md),
[insights rules](docs/ANALISIS.md), [Alexa](docs/ALEXA.md), [entertainment](docs/ENTERTAINMENT.md), [TV](docs/TV.md),
[telephony prototype](docs/TELEPHONY.md). The docs are in Spanish.

**Built with Kiro and the Amplify skill** from the [AWS Agent Toolkit](https://github.com/aws/agent-toolkit-for-aws):
the agent followed the skill's Gen 2 guides for scaffolding, data, auth, storage, functions, AI and hosting
([proof](docs/AGENT_TOOLKIT_PROOF.md)).

## Cost

Everything is pay-per-use, with no servers running all the time. Every resource is tagged `project=zulemom-care` so its
cost can be tracked on its own.

| Service | Usage for one family | Approx. monthly |
|---|---|---|
| Amplify Hosting, Cognito, AppSync, DynamoDB, Lambda, S3 | a few users, thousands of requests, a few hundred MB | $0 to a few cents (free tier) |
| Bedrock Nova Lite | ~30 daily summaries | < $0.10 |
| Polly neural | ~100 short phrases a day on the tablet | ~$1 to $3 |
| SES | ~100 emails | ~$0.02 |
| SMS | alerts only (urgent or decision) | depends on the destination; a monthly spend limit is set |

Actual cost by tag:

```bash
aws ce get-cost-and-usage --time-period Start=2026-12-01,End=2027-01-01 --granularity MONTHLY \
  --metrics UnblendedCost --filter '{"Tags":{"Key":"project","Values":["zulemom-care"]}}'
```

## Status

| Area | Status |
|---|---|
| Sign-in, invitations, admin, Settings, My account | Deployed |
| Today, medications, bed care, blood pressure and weight, quick log | Deployed |
| Insights (charts and rules) | Deployed |
| Zulemom's tablet: pill question, URGENCY, family photos | Deployed |
| Daily email (SES) | Deployed; sender verified |
| Text alerts | Deployed; SMS is in sandbox, so it only reaches verified numbers |
| Spanish / English | Sign-in, header, Today, Settings, team, tablet photos; the Family, Medications and Insights pages are still Spanish-only |
| Alexa skill, TV routines | Built; not yet tested on a real Echo or Fire TV |
| Home phone bridge | Prototype behind a flag (`VITE_ENABLE_PHONE`); not tested with the hardware |

What's next: [docs/PENDIENTES.md](docs/PENDIENTES.md).

## Run it yourself

```bash
npm ci
npm run dev:demo                  # every screen with sample data, no AWS
# or with your own backend:
export AWS_REGION=us-east-1
npx ampx sandbox                  # deploys a personal backend and writes amplify_outputs.json
npm run dev
```

Checks: `npm run build`, `npm run lint`, `npm run test:logic` (Lambda logic, in memory), `npm run test:demo`,
`npm run synth:check` (synthesizes the backend with no credentials).

**Deploy:** the app was created with `aws amplify create-app` and the `main` branch connected to this repo;
Amplify Hosting builds it with [`amplify.yml`](amplify.yml) on every merge. It needs the `SES_SENDER_EMAIL` variable
and an SPA rewrite rule. Manual steps (Bedrock model access, SES, SMS, Alexa) are in [docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md)
and [docs/ALEXA.md](docs/ALEXA.md). Test accounts: `scripts/seed-accounts.ts`.

## Credits

Built with lots of ❤ by **Alejandro Mercado** (mercadoalex[at]gmail.com), for Zulemom, and for:

- Family caregivers caring for a parent, spouse, or loved one at home
- Long-distance family members who can't always be there in person
- Adult siblings coordinating care responsibilities together
- Spouses and partners managing a loved one's health day to day

Typeface: Atkinson Hyperlegible (SIL Open Font License).

## License

Original code created for the hackathon. The `.kiro/skills/aws-amplify` directory is a copy of the official AWS skill
(repo `aws/agent-toolkit-for-aws`) and keeps its license.
