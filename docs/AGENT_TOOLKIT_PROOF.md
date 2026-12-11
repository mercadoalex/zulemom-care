# Prueba de uso del skill de Amplify (AWS Agent Toolkit)

Requisito del hackathon: construir la app con el skill de Amplify del AWS Agent Toolkit. Este documento cuenta cómo se
usó, con evidencia que se puede revisar en el repositorio, y separa lo que se puede comprobar de lo que no.

## El skill

- Es `aws-amplify`, del repositorio oficial https://github.com/aws/agent-toolkit-for-aws (`skills/core-skills/aws-amplify`).
- Está copiado en este repositorio, en [`.kiro/skills/aws-amplify/`](../.kiro/skills/aws-amplify/), así que cualquier
  agente de Kiro que abra el proyecto lo tiene disponible (Kiro IDE, CLI y Web leen `.kiro/skills/` del proyecto).
- Cubre Amplify Gen 3 y Gen 2. Este proyecto es **Gen 2** (`amplify/backend.ts`, `npx ampx`), así que se usan sus
  guías `references/gen2-*.md`.

Instalación oficial, para quien quiera repetirla:

```bash
npx skills add aws/agent-toolkit-for-aws/skills     # instala en ~/.kiro/skills/ (global) o .kiro/skills/ (proyecto)
```

## Cómo se construyó (la historia real)

1. **La idea, en Quick.** La idea, el plan, los diagramas y las especificaciones se maduraron con Amazon Quick, para
   generar la documentación. No se escribió código ahí.
2. **El primer código, con Kiro Crew.** Kiro Crew escribió el código inicial con Alejandro.
3. **El arranque del código (9 de diciembre de 2026).** Los primeros commits muestran el orden que indica el skill
   (`npm create vite` y luego `npm create amplify`) y el skill copiado al proyecto **antes** del backend:

   | Commit | Qué |
   |---|---|
   | `ea3e078` | Andamiaje de Vite + React + TypeScript |
   | `e87d697` | Se copia el skill `aws-amplify` del Agent Toolkit a `.kiro/skills/` |
   | `b8071ad` | Backend de Amplify Gen 2: auth, data, storage y funciones |

4. **El desarrollo, en Kiro Web** (del 10 de diciembre en adelante): todas las funciones, el despliegue en Amplify
   Hosting y la revisión de abajo, en PRs de este repositorio.

**Lo que no se puede comprobar:** de la sesión de arranque no se conserva el registro de qué guías del skill se
consultaron. Por eso se hizo la revisión de la siguiente sección, que cualquiera puede verificar contra el código.

## Revisión del backend contra las guías Gen 2 del skill (11 de diciembre de 2026)

El agente leyó las guías `gen2-*` del skill y comparó el backend con cada recomendación. Resultado: **CUMPLE**,
**CORREGIDO** (se cambió en el mismo PR que este documento) o **DECISIÓN** (se aparta a propósito, con la razón).

| Guía del skill | Recomendación | Dónde está en el proyecto | Resultado |
|---|---|---|---|
| `gen2-scaffolding` | Cada recurso pasa a `defineBackend()` | `amplify/backend.ts`: auth, data, storage y las 14 funciones | CUMPLE |
| `gen2-scaffolding` | `amplify_outputs.json`, `.amplify/` y `.env*` fuera de Git | `.gitignore` | CUMPLE |
| `gen2-scaffolding`, `gen2-hosting` | Node `>=22` (o 18.19 / 20.6) | `package.json` (`engines`) y `runtime: 22` en cada función | CORREGIDO: se agregó `engines` |
| `gen2-data-schema` | Exportar `Schema` y usar `defaultAuthorizationMode: 'userPool'` con reglas de dueño | `amplify/data/resource.ts` | CUMPLE |
| `gen2-data-schema` | Preferir reglas de dueño y de grupo; evitar `allow.guest()` y `publicApiKey()` en datos sensibles | `ownersDefinedIn('familyMembers' / 'caregiverMembers')` en cada modelo; grupos en las operaciones | CUMPLE |
| `gen2-data-schema` | `ownersDefinedIn` necesita un campo `a.string().array()` | `members` y `membersCreate` en `amplify/data/resource.ts` | CUMPLE |
| `gen2-data-relationships` | Índices con `.secondaryIndexes()`; sin integridad referencial, el borrado en cascada es de la app | Índices por `elderId` / `careCircleId`; `remove-elder` borra todo lo de una persona | CUMPLE |
| `gen2-data-client` | Un solo `generateClient<Schema>()` a nivel de módulo | `src/lib/client.ts` | CUMPLE |
| `gen2-auth-backend` | `defineAuth` con un método de entrada; grupos usados como `allow.group()` | `amplify/auth/resource.ts` (correo, `FAMILY` / `CAREGIVER`) | CUMPLE |
| `gen2-auth-backend` | Las identidades de invitado vienen encendidas: apagarlas si la app no las usa | `backend.ts`: `allowUnauthenticatedIdentities = false` | CORREGIDO |
| `gen2-auth-backend` | MFA opcional | Sin MFA | DECISIÓN: la usan familiares mayores y una cuidadora; un segundo factor hoy estorbaría más de lo que protege. Se revisa después del hackathon |
| `gen2-auth-web`, `gen2-frontend-config` | `<Authenticator>`, sus estilos y `Amplify.configure(outputs)` una vez al inicio | `src/App.tsx`, `src/main.tsx`, `src/lib/amplify.ts` | CUMPLE (se carga `amplify_outputs.json` con `import.meta.glob` para que compile sin el archivo y muestre un aviso) |
| `gen2-storage` | `{entity_id}` con `allow.entity('identity')`, rutas que terminan en `/*` | `amplify/storage/resource.ts` (recetas, voces, fotos) | CUMPLE |
| `gen2-storage` | A las funciones, acceso por prefijo con `grantRead` / `grantDelete` | `backend.ts`: cada función solo a su prefijo | CUMPLE (más estrecho que el ejemplo de la guía) |
| `gen2-storage-client` | Subir con `uploadData({ path })` usando el `identityId` | `src/lib/storage.ts` | CUMPLE |
| `gen2-functions` | `runtime` numérico, tiempos y memoria dentro de los límites | `amplify/functions/*/resource.ts` (`runtime: 22`; las que atiende AppSync, 30 s o menos) | CUMPLE |
| `gen2-functions` | `resourceGroupName: 'data'` en funciones que tocan Data, para evitar dependencias circulares | Todas las funciones | CUMPLE |
| `gen2-functions` | Acceso a Data con `allow.resource(fn)` y el cliente de Data, sin permisos de tabla a mano | `amplify/data/resource.ts` y `getAmplifyDataClientConfig` en cada handler | CUMPLE |
| `gen2-functions` | `addEnvironment` con referencias a recursos, nunca nombres fijos | `backend.ts` (bucket, user pool, nombre de función) | CUMPLE |
| `gen2-functions`, `gen2-sandbox-secrets` | Lo sensible, con `secret()` | Ningún secreto en variables. El único secreto (el token del puente telefónico) está en SSM como SecureString | DECISIÓN: con `secret()` el despliegue falla en cada rama que no tenga el teléfono configurado; el autorizador falla cerrado si falta. Ver `amplify/functions/phone-authorizer/resource.ts` |
| `gen2-functions` | Tareas programadas con `schedule` | `check-doses`: `schedule: 'every 15m'`. El reporte diario usa EventBridge Scheduler con zona horaria | DECISIÓN: `schedule` solo acepta UTC; el reporte debe salir a las 8 p. m. de la Ciudad de México |
| `gen2-functions-apis` | Preferir `a.query()` / `a.mutation()` con `a.handler.function()` y autorización explícita, en lugar de API Gateway | Todas las operaciones personalizadas en `amplify/data/resource.ts` | CUMPLE |
| `gen2-ai` | `a.generation()` con un modelo Claude, regla que no sea de dueño, `.arguments()` y `.returns()` | `dailySummary` (Claude Haiku 4.5, grupos) | CUMPLE |
| `gen2-ai` | No registrar en los logs las peticiones ni respuestas completas; poner retención | Los logs solo llevan conteos; retención de 1 mes en todas las funciones | CUMPLE. Sin cifrado KMS propio en los logs (DECISIÓN: costo de una llave por un riesgo bajo) |
| `gen2-hosting` | `amplify.yml` con `npx ampx pipeline-deploy --branch $AWS_BRANCH --app-id $AWS_APP_ID`, `npm ci` y `baseDirectory: dist` | [`amplify.yml`](../amplify.yml) | CUMPLE |
| `gen2-cdk-geo-pubsub` | Cambios de bajo nivel por `cfnResources` (por ejemplo, respaldo continuo en DynamoDB) | `backend.ts`: correo de Cognito por SES y **PITR en las 21 tablas** | CORREGIDO: se activó PITR |
| `gen2-cdk-geo-pubsub` | Permisos de IAM acotados donde el servicio lo permite | Bedrock, SES, Cognito y S3 acotados; Polly y SMS en `*` porque no admiten recursos | CUMPLE |

## Cómo comprobar que un agente usa el skill

En cualquier cliente de Kiro con este repositorio abierto, haga una pregunta de Amplify, por ejemplo: *"¿Cómo agrego un
campo `album` al modelo FamilyPhoto en Amplify Gen 2?"*. Kiro activa el skill porque la pregunta coincide con su
descripción (o se puede pedir con `/aws-amplify`), y la respuesta sigue `references/gen2-data-schema.md`.

## Capturas (las toma Alejandro)

- [ ] El skill `aws-amplify` en el panel **Agent Steering & Skills** de Kiro IDE (o en el menú `/`).
- [ ] Una conversación de Kiro donde se use el skill, con la pregunta de la sección anterior.
- [ ] La consola de Amplify con la rama `main` y sus despliegues en `SUCCEED` (o el log de un build con `ampx pipeline-deploy`).
- [ ] La sesión de Quick donde se maduró la idea (plan y especificaciones).

Las capturas van en [`docs/proof/`](proof/) y se enlazan aquí.
