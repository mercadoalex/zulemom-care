# Demo mode (no backend)

Walk through every screen in the browser with sample data. No AWS, no LocalStack, no account. Useful for trying the app and recording parts of the hackathon video.

```bash
npm ci
npm run dev:demo          # http://localhost:5173
npm run build:demo        # optional: static build in dist-demo/ (any static host)
```

`dev:demo` runs `vite --mode demo`, which loads `.env.demo` (`VITE_DEMO=true`, plus the simulated phone). With the flag off, the app is unchanged. `__DEMO__` is a build-time constant (`vite.config.ts`), so a normal `npm run build` contains no demo code (checked: no demo strings, CSS or chunk in `dist/`).

## Published at /demo/

Every deploy builds two versions (`npm run build:hosting`): the real app at `/` and this demo at `/demo/`
(`vite build --mode demo --base /demo/`, copied into `dist/demo`). The real bundle contains no demo code. The demo uses
no AWS and has no sign-in; its data lives in each visitor's browser (`localStorage`).

**One-time step in the Amplify console** (Hosting → Rewrites and redirects), above the default single-page-app rule:

| Source | Target | Type |
|---|---|---|
| `/demo` | `/demo/` | 301 (Permanent redirect) |
| `/demo/<*>` | `/demo/index.html` | 200 (Rewrite) |

Without them, opening `/demo/` and clicking around works, but reloading a page such as `/demo/hoy` shows the real app.

## What you see

1. **Persona picker:** "Entrar como Alejandro / Gaby / Paco (familia)" or "Entrar como Rosa (cuidadora)". It replaces the Amplify Authenticator.
2. **"MODO DEMO" banner** on every screen, including `/zulemom`. It has buttons for *Cambiar de persona*, *Reiniciar demo* and *Simular llamada de Alejandro*. It also shows who you are.
3. Every persona lands on **`/hoy`** after picking (and after login in the real app). `/zulemom` stays as a direct URL for the tablet; `/familia` is reached from the top navigation. The header greets the signed-in member ("Hola, Alejandro") and every record's "por …" shows that member's name.

| Screen | Shows |
|---|---|
| `/hoy` (every persona lands here) | Today's doses in CDMX time with big **Tomada / Rechazada** buttons (Rechazada also alerts the family), quick **Comió / Agua / Ánimo** buttons, today's logs |
| `/medicinas` | Medications and their HH:mm schedules. Family can add and edit; caregivers read only. **Foto de receta (requiere AWS)** is disabled |
| `/familia` | **Configuración** (elder profile: displayName, age, conditions, allergies, doctor, emergency contacts; family edits), **Equipo de cuidado** (care team), alerts with *Resolver*, minutes listened today, family voices (record, upload, listen), the elder's bookshelf, LibriVox books, TV routines and today's program, phone contacts, today's calls, Alexa link code |
| `/zulemom` | Big "Escuchar a mi familia" and "Hablar" buttons. "Escribir una frase" (demo only) lets you type phrases. Dose and TV announcements. "Activar llamadas" plus the banner button simulate an incoming call |

**Pill confirmation:** one dose (Metformina, "el azúcar") is always due a few minutes ago, so `/zulemom` asks right away: "Zulemom, es hora de tu pastilla de la mañana (Metformina), en la cajita del jueves. ¿Ya te la tomaste?" (compartment and day depend on the time) with huge "Sí, ya me la tomé" / "Todavía no" buttons (the browser also listens, and speaks after the first tap). "Sí" shows "Registrado por Zulemom (por voz)" in `/hoy`; "Todavía no" shows "Pospuesta 15 min (1/2)" and asks again 15 minutes later (max 2 times). Alexa reminders are not simulated in demo mode.

Phrases to try in `/zulemom`: "ya me tomé la pastilla", "me duele mucho el pecho", "quiero oír a mis nietas", "estoy aburrida", "¿qué hay hoy en la tele?". Their effects appear in `/hoy` and `/familia`.

## Sample data

Created when the demo first opens, and again on *Reiniciar demo*. Times are relative to the current time in America/Mexico_City:
- CareCircle "Familia Mercado". Elder "Zulemom", 86, with her full profile (displayName, doctor Dra. Elena López, penicillin/sulfa allergies, three emergency contacts) and her care team: **Alejandro, Gaby and Paco (familia) and Rosa (cuidadora)**, seeded as `CareMember` records with a simulated Cognito sub.
- Three medications: Losartán **TAKEN** this morning, Metformina **PENDING** now (5 minutes ago), Atorvastatina **3 hours later**. Today's PENDING doses are created by the real `check-doses` logic.
- Today's logs (meal, water, mood), recorded by Rosa and Gaby. Two alerts (DECISION, INFO).
- Three family voices (Sofi, su nieta; Alejandro, su hijo). Two suggested books. One LibriVox book in progress (Don Quijote). Two TV routines (news at 07:30, novela 3 minutes from now). Three contacts, three calls, 26 minutes listened.

## Real logic vs. mocked

| Piece | In demo mode |
|---|---|
| `voiceBrain` | **Real:** `amplify/functions/voice-brain/logic.ts` (same classifier, replies and state changes) |
| `check-doses` | **Real:** `amplify/functions/check-doses/logic.ts`, at seed time and every minute (stands in for the 15-minute schedule) |
| `resolveCaller`, `logCall` | **Real:** `amplify/functions/phone-bridge/logic.ts` |
| Time zone, intents, TV program | **Real** shared modules (`amplify/functions/shared/*`) |
| Data (`client.models`) | **Mocked:** in-memory engine (`src/demo/memoryModels.ts`, the same one the logic tests use), persisted in `localStorage` |
| `speak` (Polly) | **Mocked:** returns an error, so the app uses the browser's speechSynthesis (es-MX) |
| `voiceUrl`, uploads (S3) | **Mocked:** bundled clips, and recordings kept in `localStorage` (memory only if they don't fit) |
| `searchFreeBooks`, `addFreeBook` | **Mocked:** bundled catalog of 3 real LibriVox books (`src/demo/librivox.ts`), first 3 chapters each |
| `parsePrescription`, `dailySummary` | Not available (need Bedrock) |
| `inviteCareMember` | **Real logic** (`amplify/functions/invite-member/logic.ts`) with Cognito in memory: the demo people already have accounts; a new email gets a simulated one. No email is sent |
| Login | **Mocked:** persona picker (Alejandro, Gaby, Paco, Rosa) |

## Limitations

- **No authorization is enforced.** The in-memory client does not apply AppSync's field-level rules. The UI hides what a role can't do (for example, caregivers can't edit medications), but this is not a test of permissions. Use `scripts/smoke-sandbox.sh` on AWS for that.
- **Placeholder audio.** The three seeded family messages are short generated chimes (`scripts/make-demo-audio.ts`), not voices. Record real ones in `/familia > Voces de la familia`; they replace the chimes in the demo. In a video, use real recordings.
- **Voice output** is the browser's speechSynthesis, not Polly's "Mia". Quality depends on the Spanish voices installed on the device.
- **Speech recognition** ("Hablar") uses the browser's Web Speech API. In Chrome that sends audio to Google. Use "Escribir una frase" for a fully local demo.
- **Late at night,** times that would fall past midnight are kept within today (23:59), so the "later" dose can be very close to "now". Reset the demo during the day for the clearest walkthrough.
- **LibriVox chapters** play from archive.org and need internet access.
- **Data is per browser.** *Reiniciar demo* or clearing site data starts over. Recordings stored in memory are lost on reload.
- **Alexa and telephony** are not part of the demo, apart from the simulated incoming call on the tablet.
