# Security / Seguridad

## Reporting a problem / Reportar un problema

If you find a security problem in Zulemom Care, please write to **ayuda@zulemom.care** with "Seguridad" in the subject.
Do not open a public issue. I try to answer within 72 hours.

Si encuentra un problema de seguridad en Zulemom Care, escriba a **ayuda@zulemom.care** con "Seguridad" en el asunto.
No abra un issue público. Intento responder en menos de 72 horas.

## What the app handles / Qué datos maneja

Zulemom Care stores **health data** of an older adult (medications, doses, blood pressure, glucose, notes) and the names,
emails and phone numbers of her family and caregivers. See the privacy notice at https://zulemom.care/privacidad.

- Each record carries the list of circle members who may read it; admin actions and form rules are enforced on the server
  (AWS Lambda), not only in the UI. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Public pages (shared memorial, "On my way" link, tablet linking) use unguessable tokens and only return what they need.
- No secrets in the code: keys live in AWS Secrets Manager or Amplify environment variables. GitHub secret scanning and
  push protection are on.

## Automated checks / Revisiones automáticas

- **CI** (`.github/workflows/ci.yml`): types, lint, logic and demo tests, build, CloudFormation synth and `npm audit` of
  production dependencies on every pull request.
- **CodeQL** and **Semgrep** code scanning (Security › Code scanning).
- **Dependabot** version and security updates (`.github/dependabot.yml`).

## Supported versions

Only the `main` branch, deployed at https://zulemom.care, is supported.
