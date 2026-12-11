English | [Español](READMEspanish.md)

<p align="center">
  <img src="public/logo.svg" alt="Zulemom Care" width="300">
</p>

# Zulemom Care

Web app for families caring from a distance for an elderly relative. Project for the AWS "Amplify Your Ideas" hackathon (Dec 7 2026 – Jan 15 2027), #social-good category.

The real user is Zulemom, 86, low vision, mostly bedridden. Caregivers (Rosa, in demo mode) log medication, meals, water and mood in seconds. The family only gets alerts when something needs a decision, plus a daily AI summary. Zulemom can also talk: from a tablet (`/zulemom`) or from an Echo with Alexa. And she stays entertained: she listens to voice messages from her granddaughters, gets audiobook suggestions and picks public-domain books back up ([docs/ENTERTAINMENT.md](docs/ENTERTAINMENT.md)). TV: the family creates Alexa Routines for the Fire TV and the app suggests them to her ([docs/TV.md](docs/TV.md)). Phone prototype: the tablet answers landline calls only when she says "contesta" ([docs/TELEPHONY.md](docs/TELEPHONY.md)).

> Note: the guides under [docs/](docs/) are in Spanish for now.

> Status: scaffold. The screens are mostly empty and several functions are stubs (see "Status").

## Architecture

AWS Amplify Gen 2 (us-east-1):

- **Frontend**: React + Vite + TypeScript, Amplify UI (`Authenticator`), Amplify Hosting.
- **Auth**: Cognito with email, groups `FAMILY` and `CAREGIVER`.
- **Data**: AppSync + DynamoDB. Models: CareCircle, Elder, Medication, DoseEvent, CareLog, VitalReading, BedCareEvent, Alert, DailySummary, AlexaLink, FamilyVoice, ListeningSession, BookSuggestion, BookProgress, TvRoutine, PhoneContact, CallLog.
- **Storage**: S3, `prescriptions/{entity_id}/*` and `family-voices/{entity_id}/*` (MP3).
- **Functions**: `check-doses` (every 15 min), `parse-prescription` (Bedrock Nova), `voice-brain` (voice brain), `speak` (Polly), `alexa-handler` (with AudioPlayer), `media-url`, `free-books` (LibriVox), `phone-bridge` and `phone-authorizer` (telephony).
- **AI**: Bedrock Nova Lite (daily email summary, prescriptions) and AI Kit `dailySummary` (Claude Haiku 4.5).

Diagram and authorization model: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Alexa skill: [docs/ALEXA.md](docs/ALEXA.md). Entertainment: [docs/ENTERTAINMENT.md](docs/ENTERTAINMENT.md). Telephony: [docs/TELEPHONY.md](docs/TELEPHONY.md). TV: [docs/TV.md](docs/TV.md). Family notifications (daily email via SES, SMS alerts): [docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md). Amplify skill test: [docs/AGENT_TOOLKIT_PROOF.md](docs/AGENT_TOOLKIT_PROOF.md).

## Routes

| Route | Who | What |
|---|---|---|
| `/hoy` | Both roles (landing screen after login) | Doses, bed care (repositioning, skin, mobility), blood pressure and weight, company, quick log (meals, liquids, sleep, bathroom, signs) |
| `/familia` | Family | Family voices, bookshelf, free books, minutes listened, Alexa linking |
| `/medicinas` | Family | Medications and prescriptions |
| `/analisis` | Both roles | Habit analysis with SVG charts and rule-based observations (not a diagnosis; see `docs/ANALISIS.md`) |
| `/zulemom` | Zulemom (tablet) | Giant "Hablar" and "Escuchar a mi familia" buttons, and a red URGENCIA button |

## Requirements

- Node.js 22 and npm.
- AWS account with credentials configured (`aws sts get-caller-identity`) and region `us-east-1`.
- Region with Bedrock access (Nova and Claude) and Polly.

## Try it without a backend (demo mode)

`npm run dev:demo`: every screen with sample data, no AWS or LocalStack. Role picker: Family (Alejandro) or Caregiver (Rosa); both land on `/hoy`. See [docs/DEMO.md](docs/DEMO.md).

## Run locally

```bash
npm ci
export AWS_REGION=us-east-1
npx ampx sandbox          # deploys a personal backend and generates amplify_outputs.json
# in another terminal:
npm run dev
```

Without `amplify_outputs.json` the app compiles and shows a setup notice. With the Alexa skill, start the sandbox with `ALEXA_SKILL_ID=... npx ampx sandbox` (see [docs/ALEXA.md](docs/ALEXA.md)).

Checks:

```bash
npm run build                  # frontend
npx tsc -p amplify --noEmit    # backend (requires running the sandbox once: generates .amplify/generated)
npm run test:logic             # Lambda logic with in-memory data, no AWS
npm run test:demo              # demo mode: seed + real voice logic against the in-memory client
scripts/synth-check.sh         # synthesizes the backend (CDK) without credentials
scripts/smoke-sandbox.sh       # smoke test against a deployed sandbox (see the script)
```

Local validation with LocalStack: see [docs/LOCALSTACK.md](docs/LOCALSTACK.md). With a license that does not include AppSync and Cognito the backend cannot be deployed there.

## Deploy to Amplify Hosting

1. Push the repo to GitHub.
2. Amplify console > **Create new app** > GitHub > pick the repo and branch `main`. Amplify detects `amplify.yml`.
3. If the console asks for a service role, create it with the `AmplifyBackendDeployFullAccess` policy.
4. Under **Environment variables** add `ALEXA_SKILL_ID` (once you have the skill).
5. Under **Rewrites and redirects** add an SPA rule: source `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json|webp|mp3)$)([^.]+$)/>`, destination `/index.html`, type `200 (Rewrite)`.
6. Save and deploy.

## Cost estimate (placeholder, to validate with the AWS calculator)

| Service | Assumption | Approx. monthly cost |
|---|---|---|
| Amplify Hosting | low build and traffic | within the free tier |
| Cognito | < 50 users | $0 |
| AppSync + DynamoDB | thousands of operations | ~$0 to a few cents |
| Lambda | `check-doses` ~2,900 runs/month | $0 |
| S3 (voices, prescriptions) | a few MB | $0 |
| Bedrock (Nova + Claude) | hundreds of short calls | ~$1 |
| Polly neural | ~100 short phrases/day | ~$1 to $3 (5M free characters the first year) |

Bedrock and Polly have no free tier like the other services: set a budget in AWS Budgets for them.

## Status

| Piece | Status |
|---|---|
| Auth, Data, Storage, routes | Done |
| Zulemom mode (voice, Polly, reminders) | Implemented, untested against the backend |
| `voice-brain` | Working rules; Bedrock in TODO |
| `speak`, `alexa-handler`, `parse-prescription` | Implemented, untested |
| `check-doses` | Implemented (generates the day's doses, MISSED after 30 min and alerts); untested with real data |
| `/hoy`, `/medicinas`, alerts and summary in `/familia` | Empty (TODO) |
| Family voices (record, MP3, play on web and Alexa) | Implemented, untested against AWS or on an Echo |
| Zulemom's bookshelf (suggestions, announcement, rating) | Implemented, untested |
| LibriVox free books (search, add, resume) | Implemented; chapter enqueueing and archive.org redirects pending |
| Daily summary with minutes listened | Pending (the summary is not wired) |
| TV (registered Alexa routines, day's program, "estoy aburrida") | Implemented, untested against AWS or a Fire TV. The skill does NOT control the Fire TV |
| Telephony (voice answering, contacts, calls) | Prototype behind `VITE_ENABLE_PHONE`; untested with Asterisk or the HT813 |
| Alexa Reminders | Phase 2, documented |

## Manual steps

1. Install the Amplify skill in the AWS Agent Toolkit and capture the proof (see `docs/AGENT_TOOLKIT_PROOF.md`).
2. AWS credentials and region `us-east-1`; on a new account, bootstrap CDK from the Amplify console.
3. Bedrock > **Model catalog** (us-east-1): try **Nova Lite** and **Claude Haiku 4.5** once in the playground. Claude asks you to accept Anthropic's agreement the first time.
4. Polly: check that the es-MX neural voice (`Mia`) is available in the region.
5. Connect the GitHub repo in Amplify Hosting (previous section).
6. Alexa: create the skill at developer.amazon.com, copy its Skill ID into `ALEXA_SKILL_ID`, redeploy ([docs/ALEXA.md](docs/ALEXA.md)).
7. Create users and assign them to the `FAMILY` / `CAREGIVER` groups (Cognito), and create the first CareCircle and Elder.
8. Set a budget in AWS Budgets.
9. Family voices: grant microphone permission to the browser on the tablet and on the phones that record (HTTPS required).
10. Audible: buy the books on the Amazon account of Zulemom's Echo. The app cannot do it or verify it.
11. Alexa: after updating `skill.json` (the `AUDIO PLAYER` interface) and the model, save and rebuild the skill, and test archive.org book playback on a real Echo.
12. Check the license of each free book before using it outside the US.
13. Telephony (optional): buy the HT813, prepare the Pi with `telephony/`, create the token in SSM and enable `VITE_ENABLE_PHONE=true`. See `docs/TELEPHONY.md` (includes the shopping list and test plan).
14. TV: enable HDMI-CEC on the TV and Fire TV, create the Routines in the Alexa app and register them in `/familia > Tele` with the same phrase (guide in `docs/TV.md`). If the TV uses cable or Izzi with its own box, it probably cannot be controlled.
15. Notifications: verify the SES sender and recipients, request SES production access, create an SMS Sender ID in End User Messaging SMS, verify destination numbers, set a monthly SMS spend limit, and set `SES_SENDER_EMAIL`, `APP_URL` and `SMS_ORIGINATION_IDENTITY` (see `docs/NOTIFICATIONS.md`).

## Credits

Built with lots of ❤️ by **Alejandro Mercado** (mercadoalex[at]gmail.com) for:

- Family caregivers caring for a parent, spouse, or loved one at home
- Long-distance family members who can't always be there in person
- Adult siblings coordinating care responsibilities together
- Spouses and partners managing a loved one's health day to day

## License

Original code created for the hackathon. The `.kiro/skills/aws-amplify` directory is a copy of the official AWS skill (repo `aws/agent-toolkit-for-aws`) and keeps its license.
