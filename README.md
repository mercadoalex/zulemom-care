English | [Español](READMEspanish.md)

<p align="center">
  <img src="public/logo.png" alt="Zulemom Care" width="300">
</p>

<h3 align="center">Caring together for those who cared for us.</h3>

<p align="center">
  <a href="https://zulemom.care"><strong>Open the app</strong></a> ·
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

## For reviewers (2-minute guide)

**What it is:** a care app for one real person: my mother, 86, with glaucoma and diabetes, bedridden. The caregiver logs
care in seconds, the family sees the day from anywhere, and she has a tablet and an Alexa skill built for someone who
can barely see. Category: **#social-good** (health, older adults receiving care at home).

| Criterion | Where to look |
|---|---|
| **Innovation** | "I need help" asks what she needs, alerts the caregiver **on shift** first and the family only if nobody answers, and when someone taps "On my way" the tablet tells her out loud. One shared voice brain serves the tablet and Alexa. Each person is addressed formally or informally (tú / usted), chosen by the admin. |
| **Craft** | 27 DynamoDB models with per-record member lists; admin permissions and form validation enforced on the **server** (Lambda `circle-write` and `media-url`), not just in the UI; every form validates before sending, shows the error next to the field and reports progress and result; a change history; account export and deletion; a preliminary privacy notice (`/privacidad`). **932 logic tests + 36 demo tests**, lint with 0 errors, a CloudFormation synth check, Spanish and English. **Accessibility:** 0 WCAG 2.1 A/AA issues with axe-core on 16 screens (tablet, phone menu and public memorial included). **Loads in parts:** the first download went from 526 KB to 331 KB compressed; the phone and MP3 code only load when used. The memorial, session and dose-logging changes also went through an independent code review by a second agent, and its findings were fixed. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). |
| **Usefulness and impact** | A named user with a real problem. It replaces a family WhatsApp group where "did she take her pill?" went unanswered. It does not diagnose: insights are fixed, reviewed rules ([docs/ANALISIS.md](docs/ANALISIS.md)). |
| **Agent Toolkit** | Proof that the Amplify skill was installed and used: [docs/AGENT_TOOLKIT_PROOF.md](docs/AGENT_TOOLKIT_PROOF.md). |

**Live app, one click:** [/AmplifyYourIdeas](https://zulemom.care/AmplifyYourIdeas) opens the sign-in with a shared test account already filled in (family member or caregiver, not admin; see [docs/EVALUACION.md](docs/EVALUACION.md)).
**Run it yourself without AWS:** `npm ci && npm run dev:demo` (sample data in the browser; see [docs/DEMO.md](docs/DEMO.md)).
**What it needs at home:** [what you need](#what-you-need-at-home) and [docs/DESACOPLAMIENTO.md](docs/DESACOPLAMIENTO.md).
**License:** Apache-2.0 ([LICENSE](LICENSE)).

## What it does

**For Zulemom: her tablet** (`/zulemom`)
- Huge type and giant buttons, yellow on black for low vision. Nothing else on screen.
- At each medication time it **asks her out loud** whether she took her pill, and she answers by voice or with one button.
- **"I need help" asks what she needs:** something (her ointment, water), feeling sick, or urgent. Something goes to the
  caregiver **on shift**; if nobody answers in 5 minutes, to the family. Feeling sick or urgent goes to everyone at once.
  Chest pain, a fall or no answer at all is treated as urgent right away.
- **"On my way":** every alert text has its own link. When Rosa taps it, the tablet tells her out loud "Rosa is on her
  way".
- **URGENCY button:** a 5-second countdown to cancel, then the family and the caregiver on shift get a text.
- **Family photos as a screensaver:** when nobody is using the tablet, family photos fill the screen with the time,
  the day and a large caption ("Sofi, your granddaughter"). One tap dismisses them. They never cover a pill question,
  a call or the urgency button.
- **Pill organizer:** if the family uses a weekly pill box (one color per day; morning, afternoon, night), the pill
  question says which box and compartment ("your afternoon pills, in Thursday's box"). There is a printable filling guide.
- **Family news:** birthdays and news the family or the caregiver write ("Today is Fernanda's thesis defense"). The tablet
  and Alexa tell her once, at her first interaction after 11:30, and repeat them when she asks "what's new?".
- **She can ask** "Did I take my 12 o'clock pill?" or "Is Rosa coming tomorrow?" and gets an answer from what is logged
  and from the caregiver's schedule.
- **A red circle with a number** on "See my family photos" and "Listen to my family" when something new arrived.
- Voice messages from her grandchildren, audiobooks and TV routines through Alexa.
- **Her Audible audiobook, from the tablet:** one button, and the tablet says the command to her Echo ("Alexa, play … from Audible") with a Polly voice. No Audible API, no DRM tricks: only books the family confirms are already in her library. Details in [docs/AUDIOLIBRO_ECHO.md](docs/AUDIOLIBRO_ECHO.md).

**For the caregiver** (phone)
- Logs doses, blood pressure, meals, fluids, sleep, bathroom and repositioning in one or two taps.
- **Bed care:** repositioning every 2 or 3 hours (per her doctor). After that the app flags it in red, to prevent bedsores.
- **A photo of each medication** (the box or the pill) and its pill-organizer box and compartment in "Up next", so it
  is easy to find.

**For the family** (anywhere)
- **Today** dashboard: what's due now, what's late, and how the day is going.
- **Daily email at 8 p.m.** with a summary written by Amazon Bedrock (Nova Lite), and **text alerts** only when
  something is urgent or needs a decision.
- **Insights:** trends in blood pressure, weight, sleep, meals and bathroom habits, with rule-based observations.
  It guides; **it does not diagnose**.
- **Caregiver and backup:** the caregiver's schedule (days and hours), a monthly calendar of days off and who covers,
  "to be decided" while looking for someone, and a ready-made message to request a replacement from trusted agencies.
- **Family photos and voices:** everyone uploads from their phone. The person's own photo (optional) shows in Today and in the fact sheet for a replacement caregiver.
- **Remove a person, with a memorial if she passed away:** the admin picks a reason, downloads a ZIP of her information and types "Si entiendo". If she passed away, a **memorial** (photo, a few words, chosen photos, messages from the family and candles) can be shared with a link that can be turned off. The admin can **edit** it later (spelling, photos, main photo), **pin** one family message to the top and delete messages; each relative can delete their own. Visitors light a candle and may leave their name and where they are from: **only the family sees who**, the public page shows just the count. A circle cares for up to 3 people and has up to 30 active members.

## Responsible by design

- **Only the care circle sees the data.** Every record carries its circle's member lists, and AppSync enforces them,
  not just the UI ([authorization model](docs/ARCHITECTURE.md)).
- **One admin per circle** (whoever registered the person). Only the admin opens Settings and invites people; invites
  create the Cognito account and send a branded email with a temporary password. Admin permissions are enforced on the
  server: the person, the medications and the team are read-only for the family and are written through Lambda
  functions that check the admin. Anyone can still mark the pill organizer.
- **Change history:** every edit to medications, the person's details and the team is recorded on the server with who
  and what ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).
- **Your data is yours:** the admin can export everything as a ZIP (CSV, photos, voices) and delete the account by
  typing "Si entiendo". Prescription scans expire after 30 days; DynamoDB backups (up to 35 days) and Lambda logs
  outlive deletion.
- **No diagnosis.** Insights use fixed, reviewed rules (no AI) and always point to the doctor ([docs/ANALISIS.md](docs/ANALISIS.md)).
- **Privacy:** photos are resized and **stripped of their GPS location** before upload; files live in S3 and are only
  shown through short-lived signed URLs after a membership check.
- **A call for help is never silenced:** help alerts have no rate limit, and no answer means urgent. The "On my way"
  link is unique per text, expires in 24 hours and only answers when the button is tapped (not when a phone previews it).
- **Never in the way:** the screensaver, alerts and quiet hours are designed so the important thing is always visible.
- **Spanish and English**, following each person's browser (with a switch). Printed pages come out in the language of the screen and the daily email in the language each person picks. The voice and the SMS alerts are Spanish only. Family-written content is not translated.
- **Informal or formal "you" (tú / usted)** chosen per person by the admin; the tablet, Alexa and reminders follow it.

<p align="center">
  <img src="docs/screenshots/today.png" alt="Today dashboard: Up next, medications, blood pressure, position, meals, fluids and mood" width="49%">
  <img src="docs/screenshots/tablet-pill.png" alt="Zulemom's tablet asking about her pill in giant letters" width="49%">
  <img src="docs/screenshots/settings.png" alt="Settings for the circle admin, split into sections with icons" width="49%">
  <img src="docs/screenshots/sign-in.png" alt="Branded sign-in page" width="49%">
  <img src="docs/screenshots/tablet-ayuda.png" alt="The tablet asking what she needs after she says I need help" width="49%">
  <img src="docs/screenshots/ya-voy.png" alt="The On my way page Rosa opens from the alert text" width="49%">
  <img src="docs/screenshots/calendario.png" alt="Caregiver calendar with days off, who covers and days that are not hers" width="49%">
  <img src="docs/screenshots/guia-pastillero.png" alt="Printable guide to fill the weekly pill organizer" width="49%">
</p>

## What you need at home

<img src="public/echo-dot.png" alt="Echo Dot in my mother's room" width="240" align="right">

- **An Alexa device** (an Echo Dot, Pop or Show sold in Mexico, with Alexa set to Mexican Spanish) for hands-free voice. The voice speaks Spanish only, because it was built for my mother; the app itself is bilingual. The app works without it, but she then has to touch a screen to talk to it. See [Echo Dot on amazon.com.mx](https://www.amazon.com.mx/s?k=echo+dot).
- **A tablet or any device with a modern browser** for her screen. It is a web page, not a native app, so Android, iPad, Chromebook and laptop should all work. None has been tested on real hardware yet.

Layers diagram and alternatives: [docs/DESACOPLAMIENTO.md](docs/DESACOPLAMIENTO.md).

<a id="try-it"></a>
## Try it

**Live app, one click:** https://zulemom.care/AmplifyYourIdeas (AWS region `us-east-1`). The sign-in
opens with a shared test account already filled in; just press Sign in.

| Account | Role | What you'll see |
|---|---|---|
| `family-test@zulemom.care` | Family member, **not** admin | Today, Family, Medications, Insights, the tablet; Settings shows that only the admin can change things |
| `caregiver-test@zulemom.care` | Caregiver | Today and quick logging; no Settings |

Both accounts come with 30 days of sample data for "Zulemom" (made up), and their notifications are off, so pressing
URGENCY does not text anyone ([docs/EVALUACION.md](docs/EVALUACION.md)). The admin account is not public; ask in the
submission form if you want to see Settings, export and removal.

**Without AWS:** `npm ci && npm run dev:demo` runs every screen with sample data in the browser ([docs/DEMO.md](docs/DEMO.md)).

## How it's built

<p align="center"><em>React + Vite + TypeScript · AWS Amplify Gen 2 · us-east-1</em></p>

| Piece | AWS service | Used for |
|---|---|---|
| Hosting | Amplify Hosting | Build and deploy from `main` on every merge |
| Sign-in | Amazon Cognito | Email sign-in, `FAMILY` / `CAREGIVER` groups, invitations; branded emails sent through SES |
| Data | AWS AppSync + DynamoDB | 27 models with per-record member lists and field-level rules |
| Files | Amazon S3 | Family photos and voices, medication photos, prescriptions; one folder per identity |
| Logic | AWS Lambda (19 functions) | Dose checks, voice brain, invitations, tablet linking, daily report, alerts, "On my way" link, media and memorial, admin writes, removal and deletion |
| AI | Amazon Bedrock (Nova Lite) | Daily summary and prescription reading |
| Voice | Amazon Polly | Spanish (es-MX) neural voice for the tablet |
| Email / SMS | Amazon SES, AWS End User Messaging SMS | Daily report, invitations, alerts |
| Schedules | Amazon EventBridge Scheduler | Daily report at 8 p.m. Mexico City time; the 5-minute check after a caregiver alert |

Details: [architecture and authorization](docs/ARCHITECTURE.md), [notifications](docs/NOTIFICATIONS.md),
[insights rules](docs/ANALISIS.md), [Alexa](docs/ALEXA.md), [entertainment](docs/ENTERTAINMENT.md), [TV](docs/TV.md),
[telephony prototype](docs/TELEPHONY.md). The docs are in Spanish.

**Built with Kiro and the Amplify skill** from the [AWS Agent Toolkit](https://github.com/aws/agent-toolkit-for-aws):
the agent followed the skill's Gen 2 guides for scaffolding, data, auth, storage, functions, AI and hosting
([proof](docs/AGENT_TOOLKIT_PROOF.md)).

## Cost

Everything is pay-per-use, with no servers running all the time. Every resource is tagged `project=zulemom-care`.

- **One-time:** the logo, generated with a Bedrock image model, $0.16.
- **Fixed:** the `zulemom.care` domain, $49 a year (a niche extension with premium pricing), and a Route 53 hosted zone,
  $0.50 a month.
- **Pay-per-use, measured:** in December 2026, with one test family, **cents** (almost everything is within the free tier).
- **Pay-per-use, estimated** with AWS list prices (`us-east-1`) and these assumptions per family per month: 60 spoken phrases
  a day on the tablet (126 thousand characters of Polly neural, $16 per million), 45 thousand AppSync operations ($4 per
  million), DynamoDB on-demand, 6 thousand Lambda invocations and 90 emails. **Not included:** SMS and support.

| Families | Per month, no voice cache | Per month, with voice cache (80%) |
|---|---|---|
| 1 | $2.3 | $0.7 |
| 100 | ~$230 | ~$70 |
| 1,000 | ~$2,300 | ~$700 |
| 10,000 | order of magnitude: ~$23,000 | ~$7,000 |

Almost all of the cost is the tablet's voice (on the Echo the voice is Alexa's and costs nothing), so caching spoken phrases
is the biggest saving. More in the article and in [docs/ARTICULO.md](docs/ARTICULO.md).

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
| Zulemom's tablet: pill question, URGENCY, family photos, news, "I need help" | Deployed |
| Pill organizer, medication photos, caregiver schedule and calendar | Deployed |
| Tablet account (linked once with a code; only opens her screen; signs in by itself) | Built; not yet tested on the real tablet |
| Daily email (SES) | Deployed; sender verified |
| Text alerts and "On my way" | Deployed; SMS is in sandbox, so it only reaches verified numbers |
| Spanish / English | The whole app, including the printed pages (medical report, fact sheet, pill-organizer guide) and the daily email, which each person receives in the language they pick. The voice (Alexa and the tablet) and the SMS alerts are Spanish only, because they were built for my mother. What the family writes is not translated |
| Admin permissions, change history, export and delete account | Built; not yet checked on the real AWS deployment |
| Person's photo, removing a person, memorial (public link and candles) | Deployed; memorial created and checked on the real deployment (January 1, 2027) |
| Own domain `zulemom.care` (Amplify-managed certificate) and own email (`avisos@`, `ayuda@`) | Deployed |
| Forms in a window with validation before sending (team, medications, person, account) | Done; the rest of the forms are in [docs/PENDIENTES.md](docs/PENDIENTES.md) |
| Landing (`/AmplifyYourIdeas`) and test accounts for reviewers | Deployed; accounts `family-test@zulemom.care` and `caregiver-test@zulemom.care` ([docs/EVALUACION.md](docs/EVALUACION.md)) |
| Alexa skill | Development skill, tested in the Alexa console; not yet on her Echo |
| TV routines | Built; not yet tested on a real Fire TV |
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

Original code created for the hackathon, under the [Apache License 2.0](LICENSE) (see also [NOTICE](NOTICE)). The `.kiro/skills/aws-amplify` directory is a copy of the official AWS skill
(repo `aws/agent-toolkit-for-aws`) and keeps its license.
