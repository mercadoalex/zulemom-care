# Arquitectura

> Qué hardware hace falta (un aparato con Alexa y una tableta o navegador) y el diagrama de capas: [DESACOPLAMIENTO.md](DESACOPLAMIENTO.md).

## Diagrama

```mermaid
flowchart LR
  subgraph Usuarios
    Z["Zulemom<br/>Tableta /zulemom"]
    C["Cuidador<br/>/hoy"]
    F["Familia<br/>/familia, /medicinas"]
    A["Echo + Alexa<br/>skill es-MX"]
  end

  subgraph Amplify Hosting
    W["React + Vite SPA<br/>Amplify UI Authenticator"]
  end

  Z --> W
  C --> W
  F --> W

  W -->|AppSync, JWT Cognito| D[("Data: DynamoDB<br/>CareCircle, Elder, Medication,<br/>DoseEvent, CareLog, VitalReading,<br/>BedCareEvent, Alert,<br/>DailySummary, AlexaLink,<br/>FamilyVoice, ListeningSession,<br/>BookSuggestion, BookProgress,<br/>TvRoutine,<br/>PhoneContact, CallLog")]
  W -->|mutation voiceBrain| VB["Lambda voice-brain<br/>cerebro compartido"]
  W -->|query speak| SP["Lambda speak"]
  W -->|mutation parsePrescription| PP["Lambda parse-prescription"]
  W -->|generation dailySummary| AI["AI Kit<br/>Bedrock Claude"]
  W -->|subida de fotos| S3[("S3<br/>prescriptions/{entity_id}/*")]

  A -->|Alexa Skills Kit| AH["Lambda alexa-handler<br/>valida skill ID"]
  AH -->|Invoke, channel alexa| VB
  AH -->|AlexaLink: deviceId a elderId| D

  VB -->|clasifica intención| BR["Bedrock<br/>Nova"]
  VB -->|DoseEvent, CareLog, Alert| D
  SP --> PO["Amazon Polly<br/>es-MX neural"]
  PP --> BR
  PP --> S3

  W -->|query voiceUrl| MU["Lambda media-url"]
  W -->|searchFreeBooks, addFreeBook| FB["Lambda free-books"]
  FB -->|catálogo y MP3 HTTPS| LV["LibriVox<br/>dominio público"]
  MU -->|URL prefirmada| S3V[("S3<br/>family-voices/{entity_id}/*")]
  VB -->|URL prefirmada 1 h| S3V
  AH -->|AudioPlayer.Play| EC["Echo"]
  EC -.->|AudioPlayer.PlaybackStopped| AH
  AH -->|BookProgress, ListeningSession| D
  A -.->|"Alexa, lee título"| AUD["Audible<br/>nativo de Alexa,<br/>cuenta Amazon del Echo"]

  W -->|"resolveCaller, logCall"| PB["Lambda phone-bridge"]
  PB --> D
  AST["Asterisk en casa<br/>HT813 + Telmex"] -->|"token en SSM<br/>phone-authorizer"| PB
  W <-->|"WSS, SIP.js<br/>solo red local"| AST

  F2["Familia<br/>/familia Tele"] -->|"TvRoutine: frase y hora"| D
  D -->|"programa del día"| W
  VB -->|"BORED_SUGGEST: UNA sugerencia<br/>ASK_TV_SCHEDULE"| D
  EC -->|"Alexa, quiero ver las noticias"| RT["Rutina de Alexa<br/>(la creó la familia)"]
  RT -->|"HDMI-CEC"| FTV["Fire TV + tele"]
  AH -.->|"sugiere la frase,<br/>no controla el Fire TV"| EC

  CD["Lambda check-doses<br/>cada 15 min"] --> D
  D -->|Alert DECISION / URGENT| F
```

Las alertas llegan a la familia por el dashboard `/familia` (lectura de `Alert`).
Notificaciones push, SMS o email quedan como trabajo futuro.

## Autenticación

Cognito con email. Dos grupos globales: `FAMILY` y `CAREGIVER`. Sirven para enrutar la UI y proteger las operaciones sin registro (`parsePrescription`, `voiceBrain`, `speak`).

## Autorización de datos: multi-owner con listas de miembros

Problema: un grupo de Cognito es global. Una regla `allow.group('FAMILY')` en un modelo daría a todas las familias acceso a los datos de todas las demás.

Solución elegida: cada registro lleva dos listas de identidades de Cognito (`sub::username`):

| Campo | Regla | Permisos |
|---|---|---|
| `familyMembers` | `allow.ownersDefinedIn('familyMembers')` | CRUD completo |
| `caregiverMembers` | `allow.ownersDefinedIn('caregiverMembers').to([...])` | Limitado (tabla siguiente) |

| Modelo | CAREGIVER puede |
|---|---|
| DoseEvent | create, read, update |
| CareLog | create, read |
| VitalReading | create, read |
| BedCareEvent | create, read |
| Alert | create, read |
| PhoneContact, CallLog, TvRoutine | read |
| FamilyVoice | read, update (hoy sin limitar a playCount) |
| ListeningSession | create, read |
| CareCircle, Elder, Medication, DailySummary, AlexaLink, BookSuggestion, BookProgress, CareMember | read |

## Equipo de cuidado y Cognito

`/familia > Equipo de cuidado` administra el modelo `CareMember` (displayName, rol `FAMILY|CAREGIVER`, parentesco, email, teléfono, activo). Solo la familia edita; la cuidadora solo lee.

Cómo se mapea un miembro a un usuario de Cognito (`inviteCareMember`, `amplify/functions/invite-member`):

1. La familia crea el `CareMember` con su correo y rol, y oprime **Invitar por correo**.
2. La Lambda comprueba que quien llama esté en `familyMembers` del miembro (entra a Data por IAM, así que esa es la barrera) y que el miembro esté activo y tenga un correo válido.
3. Cognito: busca al usuario por correo (`ListUsers`). Si no existe, lo crea con `AdminCreateUser` y una contraseña temporal, con `MessageAction: SUPPRESS` (Cognito no manda nada). Si existe pero nunca entró (`FORCE_CHANGE_PASSWORD`), le pone una temporal nueva (`AdminSetUserPassword`, `Permanent: false`). Si ya usa la app (otro círculo), no se toca su contraseña. Luego `AdminAddUserToGroup` con el grupo de su rol.
4. Pone la identidad `sub::username` en la lista de su rol del `CareCircle` y de **todos** los registros del círculo, y la quita de la otra lista (cambio de rol). Si el miembro estaba ligado a otra cuenta (se corrigió el correo), esa cuenta pierde el acceso. Lo hace `amplify/functions/shared/membership.ts`, de 10 en 10 y sin tocar lo que ya está bien.
5. Guarda `cognitoSub` e `invitedAt` en el `CareMember` y, al final, manda el correo por SES desde `SES_SENDER_EMAIL`, con el enlace a la app y la contraseña temporal. Así nadie entra antes de tener acceso. La contraseña nunca se registra en los logs.
6. Al entrar por primera vez, el inicio de sesión de Amplify le pide elegir su propia contraseña.

Se puede repetir sin riesgo: sirve para reenviar la invitación, aplicar un cambio de rol o terminar una que se cortó (AppSync corta los resolvers a los 30 s). Permisos de la Lambda: `cognito-idp:ListUsers`, `AdminCreateUser`, `AdminSetUserPassword` y `AdminAddUserToGroup` solo sobre el user pool de la app, y `ses:SendEmail` sobre las identidades de la cuenta. En el modo demo corre la misma lógica con Cognito en memoria y sin mandar el correo.

Límite conocido: el grupo de Cognito es el rol global. Si alguien es familia en un círculo y cuidadora en otro, la interfaz le muestra las opciones de familia en los dos; los datos siguen protegidos por las listas de cada registro.

`recordedBy`: cada registro (DoseEvent, CareLog) guarda el `displayName` del miembro que lo capturó (en modo demo, el de la persona elegida; en la app real, el nombre de usuario de Cognito), y la UI lo muestra como "por Gaby". El encabezado saluda al miembro con sesión iniciada ("Hola, Alejandro").

## Almacenamiento

### Qué puede modificar cada rol (autorización por campo)

Problema encontrado en la revisión: a nivel de modelo, un cuidador con `update` (por ejemplo en `DoseEvent` o `FamilyVoice`) podía enviar también `familyMembers` y darse, o dar a otra persona, acceso de familia. La síntesis lo avisaba: "owners may reassign ownership".

Decisión: **autorización a nivel de campo (field-level)** de Amplify Data, no una mutation personalizada. Una regla de campo reemplaza a la del modelo para ese campo, y Amplify la hace cumplir en AppSync, sin Lambda adicional ni viaje extra. Se descartó mover la membresía a una mutation con validación en Lambda porque obliga a reescribir todas las altas del cliente y duplica reglas que AppSync ya sabe aplicar.

| Campo | Familia | Cuidador |
|---|---|---|
| `familyMembers`, `caregiverMembers` (todos los modelos) | leer, crear, actualizar | leer. Crear solo en los modelos donde el cuidador crea registros (necesita copiarlas al crear). **Nunca actualizar** |
| Campos estructurales de `DoseEvent`: `careCircleId`, `elderId`, `medicationId`, `scheduledAt` | todo | leer y crear. No actualizar |
| Campos operativos de `DoseEvent`: `status`, `recordedBy`, `note` | todo | leer, crear y actualizar |
| `FamilyVoice`: `playCount`, `lastPlayedAt` | todo | leer y actualizar |
| `FamilyVoice`: resto (`title`, `s3Key`, `recordedByName`, `message`, ids...) | todo | solo leer |
| `CareLog`, `VitalReading`, `BedCareEvent`, `Alert`, `ListeningSession`, `FamilyNews` | todo | crear y leer (nunca actualizar ni borrar) |
| Resto de modelos | todo | solo leer |

Otras correcciones de la misma revisión:
- `CareCircle`: solo el grupo `FAMILY` puede crear un círculo. Antes bastaba con estar autenticado y ponerse como dueño.
- `dailySummary` (Bedrock, cuesta dinero): solo los grupos `FAMILY` y `CAREGIVER`. Antes cualquier usuario autenticado.
- Una persona sin grupo asignado no puede crear nada ni llamar a las operaciones personalizadas.

Qué no cubre:
- Un cuidador puede crear registros nuevos (por ejemplo un `CareLog`) con listas de miembros arbitrarias. Solo expone ese registro suyo; no puede tocar los existentes.
- Un miembro de la familia puede agregar o quitar a otros miembros de la familia. Es intencional.
- Las Lambdas usan IAM y se saltan estas reglas; cada una comprueba la pertenencia a mano (`shared/auth.ts`).

Se verifica con `scripts/smoke-sandbox.sh` (un `CAREGIVER` intenta modificar `familyMembers` y debe fallar).

Las listas se copian del `CareCircle` a cada registro hijo al crearlo (desnormalización). Todo registro lleva además `careCircleId`.

Consecuencias y TODO:
- Alta o baja de un miembro exige actualizar las listas de todos los registros del círculo. Pendiente: función de invitación que lo haga por lote.
- Pendiente: asignar el grupo Cognito (`FAMILY` o `CAREGIVER`) al registrarse (trigger post-confirmación o alta manual en la consola).
- Las funciones Lambda acceden por IAM (`allow.resource(...)` a nivel de schema), que se salta las reglas por registro. `voice-brain` compensa verificando a mano que quien llama sea miembro del círculo del `Elder`.
- Alternativa descartada: un grupo Cognito por círculo (`groupsDefinedIn`). Limita el número de grupos y obliga a administrar Cognito en cada alta.

## Almacenamiento

- `prescriptions/{entity_id}/*` y `family-voices/{entity_id}/*`: cada identidad de Cognito lee y escribe solo su carpeta.
- `parse-prescription` lee `prescriptions/*` con permiso propio y valida el prefijo de la clave.
- `voice-brain` y `media-url` leen `family-voices/*` con permiso propio y emiten URLs prefirmadas tras comprobar la pertenencia al círculo.

## Fotos de la familia (salvapantallas del modo Zulemom)

- **Subir** (`/familia › Fotos de la familia`, `src/components/FamilyPhotos.tsx`): cualquiera de la familia elige una foto y escribe el pie ("Sofi, tu nieta"). Antes de subirla, `src/lib/photo.ts` la endereza, la reduce a 1600 px por el lado largo y la guarda como JPEG: pesa unos 200-400 KB y pierde los metadatos EXIF, incluida la ubicación GPS. Va a `family-photos/<identityId>/` en S3 y se crea un `FamilyPhoto` con quién la subió (`uploaderIdentity`).
- **Ver** (query `familyPhotos(elderId)`, Lambda `media-url`): comprueba que quien llama sea del círculo y devuelve las fotos con URL prefirmada de 1 h y `canDelete`. Solo firma claves de `family-photos/`, aunque el cliente haya escrito otra.
- **Quitar** (mutación `removeFamilyPhoto`): solo quien la subió o el administrador del círculo. Borra primero el archivo y luego el registro; si S3 falla, el registro se queda para reintentar. Nadie puede borrar un `FamilyPhoto` directo desde el cliente.
- **Insignias de novedades** (`src/components/NewBadge.tsx`, lógica en `shared/badges.ts`): un círculo rojo con el número (1 a 9, luego "9+") en la esquina de "Escuchar a mi familia" (mensajes de voz con `playCount` 0) y de "Ver fotos de mi familia" (fotos subidas después de la última vez que se mostraron). Los mensajes se revisan al abrir y cada minuto. Las fotos se comparan con `zc.photosSeenAt.<persona>` en el navegador de la tableta; la primera vez no se marca nada, para no avisar de todo el archivo. Al mostrarse las fotos (botón o salvapantallas) se actualiza la marca. Un lector de pantalla lo oye como "2 fotos nuevas".
- **Salvapantallas** (`src/components/PhotoScreensaver.tsx`): tras 2 minutos sin tocar la tableta (20 s en el demo), o con el botón "Ver fotos de mi familia", las fotos salen a pantalla completa, una cada 9 s, con la hora, el día y el pie en letra grande. Un toque las quita; ese toque no llega a los botones de abajo. Va en la capa 38: debajo de URGENCIA (40), de su cuenta regresiva (45) y de la llamada (50). Además se quita sola, y la espera vuelve a empezar, si hay una pregunta de pastilla, una llamada, una voz o audio. Respeta "reducir movimiento" del sistema.

## Administrador del círculo

Uno solo: quien registró a la persona. Se guarda en `CareCircle.adminIdentity` ("sub::username"). La regla de campo `ownerDefinedIn('adminIdentity')` solo deja fijarlo al CREAR el círculo y exige que sea la identidad de quien lo crea; después solo se lee. Ceder el papel pasa por `transferAdmin`. Los círculos anteriores no lo tienen: entonces es `familyMembers[0]`, que es quien los registró (`circleAdmin` en `amplify/functions/shared/membership.ts`).

Qué hace el administrador hoy:
- **Configuración** (`/configuracion`) solo aparece y solo abre para él (`src/lib/useAdmin.ts`). La excepción es alguien de la familia que todavía no ha registrado a nadie: entra para registrar a la primera persona y queda como administrador. Configuración es un tablero de secciones con ícono (Datos de la persona, Equipo e invitaciones, Avisos de la familia, Personas que cuidamos, Administrador), cada una en `/configuracion/<sección>` con el menú de secciones arriba, más accesos a lo que vive en otras pantallas (medicinas, fotos y voces, tele y Alexa).
- **Invitar** (`inviteCareMember`): solo él; lo comprueba la Lambda.
- **Borrar cualquier foto** (`removeFamilyPhoto`); los demás, solo las suyas.
- **Ceder el papel** (Configuración › Administrador; mutación `transferAdmin`) a alguien de la familia que ya tiene acceso.
- **Quitar a una persona** (Configuración › Personas que cuidamos; mutación `removeElder`, Lambda `remove-elder`): borra a la persona con todo su historial (los modelos de `ELDER_MODELS`) y sus fotos y voces de S3. Se confirma escribiendo su nombre. No se puede quitar a la única persona del círculo. Es idempotente: si se corta, repetir termina. Una prueba revisa que `ELDER_MODELS` tenga todos los modelos con `elderId`.
- **Una persona por tableta:** el modo Zulemom ya no tiene menú de persona; muestra a la que está elegida al entrar.
- **Mi cuenta** (`/cuenta`, el enlace "Hola, …" del encabezado) es para todos: datos, papel y sus propios avisos.

**Qué impone el servidor** (no solo la interfaz). Los modelos `Elder`, `CareMember`, `Medication`, `NotificationPreference`, `FamilyNews`, `PhoneContact`, `BackupContact`, `BookSuggestion`, `TvRoutine`, `CareCoverage`, `FamilyPhoto` y `FamilyVoice` son de solo lectura (o de lectura y borrado) para la familia, y de solo lectura para la cuidadora (también sus listas de miembros). Todo cambio pasa por una Lambda que entra por IAM y comprueba quién llama:

| Mutación (Lambda) | Quién puede |
|---|---|
| `saveElder` (`circle-write`): registrar a una persona o cambiar sus datos | Solo el administrador. Excepción: cualquier miembro de la familia puede prender o apagar el pastillero (`pillbox`, desde Medicinas) |
| `saveMedication` (`circle-write`): agregar o cambiar una medicina (nombre, dosis, horario, pastillero, baja) | Cualquier miembro de la familia |
| `saveMember` (`circle-write`): agregar o cambiar a un miembro del equipo, su horario, reactivarlo | Solo el administrador |
| `renameMe` (`circle-write`): cambiar su propio nombre | Cada quien, solo el suyo |
| `saveNews` (`circle-write`): agregar una noticia o cumpleaños | Familia o cuidadora de la persona. Borrar es solo de la familia |
| `savePhoneContact` (`circle-write`): agregar o cambiar un contacto del teléfono, o su lista blanca | Familia de la persona. Número en E.164 y sin repetir, máximo 40 |
| `saveBackupContact` (`circle-write`): agregar o cambiar una agencia o suplente, o activarla o desactivarla | Familia del círculo. Máximo 30 |
| `saveBookSuggestion`, `saveTvRoutine` (`circle-write`): libros del librero y rutinas de tele | Familia de la persona. Máximo 100 libros y 30 rutinas |
| `saveCoverage` (`circle-write`): anotar descanso, cobertura o "por definir" de la cuidadora | Familia de la persona. Quita el "por definir" del día cuando alguien cubre |
| `addFamilyPhoto`, `addFamilyVoice` (`media-url`): registrar una foto o un mensaje de voz ya subido a S3 | Familia de la persona. Revisa en S3 que el archivo exista, sea JPEG (máx. 4 MB) o MP3 (máx. 3 MB) y esté en su carpeta; el rechazado se borra. Máximo 200 fotos y 100 mensajes |
| `markVerified` (`circle-write`): marcar `CareMember.verifiedAt` | Cada quien, solo en las filas que apuntan a su propio sub, al entrar a la app. La familia ve «Verificado» o «NO verificado» en Equipo |
| `saveNotificationPrefs` (`notification-prefs`) | El administrador (de cualquiera) o el propio miembro (`CareMember.cognitoSub` = su sub) |
| `transferAdmin` (`circle-write`): ceder el papel de administrador | Solo el administrador actual, a un familiar activo que ya tiene acceso (la identidad nueva sale del propio círculo, no de lo que mande la pantalla). Queda en el historial |
| `deleteCircle` (`delete-circle`): eliminar la cuenta y todos los datos | Solo el administrador, y solo con la frase "Si entiendo" (el servidor la vuelve a comprobar) |
| `inviteCareMember`, `removeElder`, `unlinkTablet` | Solo el administrador |

`circle-write` valida los campos contra una lista cerrada (`ELDER_SPEC`, `MEMBER_SPEC`): un campo desconocido es un error, y nadie puede cambiar por esta vía las listas de miembros, el círculo ni `cognitoSub` (solo al registrarse el administrador se liga a sí mismo). Una persona o un miembro nuevo heredan las listas del círculo. Las pruebas de `scripts/circle-write-tests.ts` usan un cliente en memoria: prueban la lógica de las Lambdas, no las reglas de AppSync.

El círculo (`CareCircle`) también es de solo lectura: se crea con el grupo FAMILY (quien registra a la persona), y después nadie lo cambia ni lo borra desde la API. Sus listas de miembros las cambian las Lambdas de invitación (por IAM). Los demás modelos de la persona (contactos, tele, noticias) los edita toda la familia a propósito.

## Tú o usted

A cada persona se le habla de **tú** o de **usted**, y lo decide el administrador en Configuración › Datos de la persona › "Cómo le hablamos" (`Elder.address`: `TU` o `USTED`). Al registrar a una persona nueva se pregunta, con **usted** por defecto (lo más seguro con quien no se conoce). Una persona que ya existía y no tiene el ajuste sigue de **tú**, para que no cambie nada. Cambiar el ajuste queda en el historial.

- **Qué cambia:** todo lo que ELLA oye o lee: las respuestas de voz (`voice-brain`), la pregunta de la pastilla, "¿Qué necesitas?" y sus respuestas, la tele, los recordatorios diarios de Alexa, las frases de la skill de Alexa y los textos de la pantalla de la tableta (sus botones, mensajes y la llamada entrante).
- **Qué no:** los avisos y mensajes para la familia y las cuidadoras (SMS, correo, alertas, historial) van siempre de usted, y el texto que escribe la familia se muestra como lo escribió (noticias, notas de las voces, recomendaciones de libros).
- **Cómo está hecho:** `shared/address.ts` (`addressOf(elder)` y `pick`). Cada frase para ella se escribe junta en las dos formas, `u('te tomaste tu pastilla', 'se tomó su pastilla')`, y la forma sale del `Elder` que ya se leía en cada lugar; no se adivina ninguna conjugación. En Alexa, `AddressInterceptor` lee el ajuste una vez por petición. En la tableta, la pantalla lo pasa a sus componentes. Un aparato de Alexa sin vincular (todavía no hay persona) habla de tú.
- **Recordatorios de Alexa:** guardan su texto, así que cuando cambia el ajuste se borran y se vuelven a crear la próxima vez que se abre la skill.
- **Pruebas:** `scripts/address-tests.ts` repite las frases de usted de antes del cambio a tú y corre la voz completa con una persona de usted, una de tú y una sin ajuste, y falla si alguna respuesta mezcla las formas.
- **Para agregar una frase nueva para ella:** escribirla con `u(tú, usted)` y agregarla a esas pruebas; una sola forma haría que a una de las dos se le hable mal.

## Idiomas (español e inglés)

La interfaz está en español e inglés (`src/lib/i18n.ts`: `t(es, en)` para textos de pantalla, `l()` para etiquetas de la lógica compartida y `dayNameIn`/`longDateIn` para fechas). El idioma sale del navegador y se recuerda. Ya están en los dos idiomas: Hoy (todas sus pestañas: medicinas, cuidados en cama, aseo, presión y peso, compañía, registro y bitácora), Familia con todas sus secciones, Medicinas, Análisis, Configuración (Datos de la persona y el registro de una persona nueva, el equipo, los avisos), Mi cuenta, el historial, las notificaciones y la pantalla de la tableta. Pendiente: ver `docs/PENDIENTES.md`.

- **Lo que va a la casa sigue en español:** lo que la tableta y Alexa le dicen a Zulemom (la pregunta de la pastilla, las respuestas de voz), los SMS de alerta y las frases que se dicen a Alexa. La tableta traduce sus botones y textos de pantalla, pero no lo que dice en voz alta. La voz en inglés está anotada como pendiente sin fecha en `docs/PENDIENTES.md`.
- **Páginas impresas y reporte médico:** Reporte, Ficha y guía del Pastillero salen en el idioma de la pantalla (`t(es, en)` en la página; `buildMedicalReport({ lang })` para el contenido). El diccionario de etiquetas (`EN`) vive en `amplify/functions/shared/labels-en.ts`, sin React, para que lo usen la web y las Lambdas; `bedCareLabel`, `findingsText` y `longDateMx` aceptan `lang`.
- **Correo diario por persona:** `NotificationPreference.language` ('es' por omisión o 'en'), que cada quien elige en Avisos. `daily-report` arma el reporte y el resumen una vez en español (que es lo que se guarda en `DailySummary`) y, solo si algún destinatario eligió inglés, una vez en inglés (`composeFromInput(input, summarize, lang)`); el resumen con IA usa `dailySummaryPrompt(lang)`. `buildReport`, `fallbackSummary` y `renderEmail` salen en el idioma de `DayReport.lang`; una prueba revisa que el correo en inglés no traiga español salvo lo que escribió la familia.
- **El contenido de la familia no se traduce:** nombres, indicaciones de las medicinas, noticias, pies de foto, títulos de voces y descripciones de rutinas de tele se muestran como se escribieron.
- **Etiquetas de la lógica compartida:** las tablas de opciones (`MEAL_RATINGS`, `MOODS`, `POSITIONS`, `SKIN_AREAS`…) se traducen con `l()` y el diccionario de `i18n.ts`; `scripts/i18n-tests.ts` falla si a alguna le falta su traducción. Las funciones que arman frases (`logLabel`, `vitalsLabel`, `vitalsAdvice`, `validateVitals`, `validateLimits`, `insights`) aceptan `lang` (español por defecto, porque también las usan el reporte y las Lambdas).
- **Análisis:** `insights()` y `daySeries()` aceptan `lang` (`'es'` por defecto: lo usan el reporte y las Lambdas). Las observaciones, sus acciones y las etiquetas de los días salen en el idioma pedido, con los mismos ids y tonos; una prueba revisa que con casi todas las reglas activas no quede español en la versión en inglés.
- **Historial de cambios:** cada cambio se anota en los dos idiomas (`ChangeLog.text` y `textEn`, de `shared/changes.ts`) y la pantalla muestra el del idioma de quien mira. Los registros anteriores a esto solo tienen español y se ven así.

## Eliminar la cuenta y todos los datos

**Configuración › Administrador › Eliminar la cuenta y todos los datos** (solo el administrador). Pensado para que una familia pueda cerrar su cuenta y no quede nada, también si más adelante cada familia es un cliente (cada círculo ya es un inquilino aparte: todos sus registros llevan su `careCircleId` y sus listas de miembros).

- **Confirmación:** hay que ESCRIBIR "Si entiendo" (no se puede pegar: la pantalla bloquea el pegado y soltar texto) y tocar el botón rojo **Eliminar**. No distingue mayúsculas, acentos ni espacios de más. Es inmediato, sin plazo. El servidor vuelve a comprobar la frase, así que llamar a la API sin ella no borra nada.
- **Qué borra (`deleteCircle`, Lambda `delete-circle`):** cada persona con todo su historial (`ELDER_MODELS`) y sus archivos de S3 (fotos y voces de la familia, fotos de medicinas y las recetas de las que salieron); las cuentas de inicio de sesión de las tabletas; los avisos, contactos de respaldo e historial de cambios; las cuentas de la familia y la cuidadora; el equipo; y, al final, el círculo.
- **Cuentas compartidas:** si alguien también está en otro círculo, su cuenta se conserva (solo se borra la parte de este círculo).
- **Se puede repetir sin riesgo:** AppSync corta a los 30 s, así que la Lambda trabaja unos 20 s y devuelve `done: false`; la pantalla vuelve a llamar hasta `done: true`. Las cuentas de las tabletas se borran antes que sus registros, y las de las personas antes que el equipo, para que un corte a la mitad se pueda terminar. Si el círculo ya no existe, responde `done: true`.
- **Lo que no borra:** los recordatorios que se crearon dentro de Alexa (se quitan desde la app de Alexa); las copias de seguridad de las tablas de DynamoDB (recuperación a un punto en el tiempo, hasta 35 días, y caducan solas); los registros de las Lambdas (1 mes); y lo que AWS conserve para facturación.
- **Recetas:** las fotos de recetas solo sirven para leer la receta, así que el bucket las borra solas a los 30 días (regla de ciclo de vida de `prescriptions/`, en `backend.ts`).
- **Demo:** no se puede eliminar; la pantalla lo explica.
- **Pendiente:** exportar los datos antes de borrar (reporte, medicinas, historial, voces y fotos). Para un servicio con clientes también harían falta un aviso de privacidad y atender las solicitudes de acceso, rectificación, cancelación y oposición.
- **Más adelante (casas de retiro y geriátricos):** hoy el círculo tiene un solo administrador, pocas personas y una lista simple de cuidadoras. Una institución necesitaría muchas personas por círculo, varios administradores, turnos, familiares que solo vean a su familiar y facturación por cliente.

## Historial de cambios

Quién cambió qué y cuándo ("Gaby cambió la dosis de Losartán: 50 mg → 100 mg"), visible para la familia en **Familia › Historial** (`/familia/historial`). Se anota **en el servidor, junto con el cambio**: `circle-write` (saveElder, saveMedication, saveMember) escribe un registro `ChangeLog` después de guardar, con el nombre de quien llama (su `CareMember` por `cognitoSub`; si no se encuentra, "Alguien de la familia"). Como las medicinas, la persona y el equipo ya no se pueden escribir desde la pantalla directamente, un cambio no puede saltarse el historial.

- **Qué se anota:** medicinas (agregar, dosis, horario, nombre, para qué es, indicaciones, compartimento, baja y reactivar), datos de la persona (qué campos, no sus valores; prender o apagar el pastillero; registrar a una persona) y equipo (agregar, cambiar teléfono, horario, rol, desactivar y reactivar). Una medicina guardada sin cambios no deja rastro, ni un cambio que se niega.
- **Qué no:** teléfonos, correos ni datos de salud (solo "cambió las alergias"), el registro del propio administrador al crear el círculo, ni el cambio de nombre propio. No incluye lo que anota la cuidadora (tomas, cuidados), que ya tiene su propia bitácora.
- **Si falla al anotar,** el cambio ya guardado se queda y el error solo va al registro de la Lambda: el historial no frena el cuidado.
- `ChangeLog` es de solo lectura para la familia (`familyMembers`), se actualiza con la membresía (`CIRCLE_MODELS`, solo familia) y se consulta por `careCircleId` y `at`. La pantalla trae hasta 1,000 y los muestra de 10 o 20 con búsqueda (`shared/list-view.ts`). Los textos están en `shared/changes.ts`, con pruebas en `scripts/changes-tests.ts`.
- **Lo que no cubre:** fotos de medicinas, contactos del teléfono, rutinas de tele, noticias y la gente invitada o quitada (`inviteCareMember`).

## Funciones

| Función | Disparador | Estado |
|---|---|---|
| `check-doses` | EventBridge cada 15 min | Genera los DoseEvent del día a partir de `Medication.schedule` (hora de CDMX, guardados en UTC), marca MISSED a los 30 min y crea una Alert DECISION. Sin probar |
| `parse-prescription` | Mutation `parsePrescription` | Implementación base (Nova, Converse), sin probar |
| `voice-brain` | Mutation `voiceBrain` e invocación directa desde `alexa-handler` | Reglas funcionales, Bedrock en TODO |
| `speak` | Query `speak` | Implementada (Polly), sin probar |
| `alexa-handler` | Alexa Skills Kit (incluye AudioPlayer) | Implementada, sin probar con dispositivo |
| `media-url` | Query `voiceUrl` | Implementada, sin probar |
| `phone-bridge`, `phone-authorizer` | Queries `resolveCaller`, `logCall`; autorizador Lambda de AppSync | Implementadas, sin probar. Ver [TELEPHONY.md](TELEPHONY.md) |
| `free-books` | Queries/mutations `searchFreeBooks`, `addFreeBook` | Implementada, sin probar |
| `dailySummary` | AI Kit `a.generation()` (Claude) | Declarada; la UI la llamará |

## Cerebro de voz compartido

Contrato (ver `amplify/functions/voice-brain/types.ts`):

```ts
input:  { elderId, utterance, channel: 'web' | 'alexa', locale: 'es-MX', intentHint? }
output: { replyText, actions[], intent }
```

Intenciones: `CONFIRM_DOSE`, `REFUSE_DOSE`, `LOG_MEAL`, `LOG_WATER`, `REPORT_SYMPTOM`, `ASK_STATUS`, `CALL_FAMILY`, `PLAY_FAMILY_VOICE`, `ASK_BOOK_SUGGESTION`, `RATE_BOOK`, `RESUME_BOOK`, `BORED_SUGGEST`, `ASK_TV_SCHEDULE`, `ASK_NEWS`, `NEWS_TODAY`, `ASK_CAREGIVER`, `ANSWER_CALL`, `DECLINE_CALL`, `HANG_UP`, `SMALL_TALK`. Las tres últimas de llamada solo se activan con `context` = `incoming_call` o `in_call`.

Las acciones `PLAY_AUDIO` llevan `url` (HTTPS), `token` (`fv:<id>` o `bk:<id>:<capítulo>:<offset>`) y `offsetMs`. La web las reproduce con `<audio>`; Alexa las convierte en `AudioPlayer.Play`. Detalle en [ENTERTAINMENT.md](ENTERTAINMENT.md).

Campos opcionales solo para invocación directa (Alexa): `targetId`, `offsetMs`, `excludeId`, `chapterDelta`. Desde la web, `intentHint` solo se acepta si es `NEWS_TODAY` o `ASK_NEWS`; cualquier otra pista se ignora.

- Un síntoma de alarma (dolor de pecho, caída, falta de aire, sangre) o un pedido de ayuda crea una `Alert` `URGENT`. Otros síntomas y los rechazos de dosis crean una `Alert` `DECISION`.
- Alexa ya resuelve la intención con su modelo de interacción y la envía como `intentHint`. La frase libre (`CatchAllIntent`) pasa por el clasificador.
- Hoy el clasificador son reglas con regex. El paso a Bedrock Nova está marcado con TODO y el permiso IAM ya existe.

## Tele

Una skill personalizada no puede controlar el Fire TV. La familia crea Rutinas de Alexa en la app de Alexa; nuestra app registra la frase (`TvRoutine`) y se la sugiere a Zulemom: en `/zulemom` a la hora del programa, al abrir la skill de Alexa y cuando dice que está aburrida. Detalle en [TV.md](TV.md).

Horas de programas: siempre en `America/Mexico_City` (`amplify/functions/shared/tv.ts`, compartido por backend y web).

## Vinculación de Alexa

Sin account linking OAuth. La familia genera un código de 6 dígitos en `/familia` (registro `AlexaLink` en estado `PENDING`, vence en 15 min). El cuidador lo dicta una vez a Alexa. `alexa-handler` guarda `deviceId` y `alexaUserId`, y el estado pasa a `LINKED`. Detalle en `docs/ALEXA.md`.

## Seguridad

- El skill ID es `eventSourceToken` del permiso `lambda:InvokeFunction` para `alexa-appkit.amazon.com`, y `alexa-handler` lo vuelve a comprobar en cada evento (falla cerrado si falta).
- Pendiente: limitar intentos de código por dispositivo.
- Telefonía: Asterisk se autentica con un token (SSM) mediante un autorizador Lambda; la tableta usa Cognito y `phone-bridge` comprueba la pertenencia. Las credenciales SIP de la tableta nunca van en variables `VITE_*`.
- No se versionan secretos ni `amplify_outputs.json`.
- Datos de salud de una persona real: antes de producción, revisar privacidad, consentimiento y cifrado con clave propia (KMS).

## Hora y zona horaria

Regla: **se guarda en UTC y se calcula y muestra en `America/Mexico_City`.** El módulo compartido `amplify/functions/shared/time.ts` (usado por las Lambdas y la web) convierte "HH:mm" locales a instantes UTC, calcula el día local y formatea la hora.

- `Medication.schedule` ("HH:mm") se interpreta en CDMX. `check-doses` crea el `DoseEvent` con `scheduledAt` en UTC (19:00 CDMX = 01:00 UTC del día siguiente).
- Las ventanas de dosis de `/zulemom`, `voice-brain` y el saludo de Alexa comparan instantes UTC, así que no dependen de la zona.
- Lo que Zulemom oye o la familia ve (por ejemplo "le toca a las 7 de la noche") sale de convertir el instante a CDMX.
- Pendiente: guardar la zona por persona (`Elder`).

## Pruebas y validación

| Qué | Cómo | Qué valida |
|---|---|---|
| Lógica de `check-doses` y `voice-brain` | `npm run test:logic` (cliente de Data en memoria) | Conversión de zona horaria, generación de dosis, intenciones, alertas, tratamiento de tú. **No** valida AppSync, IAM ni autorización por campo |
| Síntesis CDK | `scripts/synth-check.sh` | Que el backend se construye y las 11 Lambdas se empaquetan |
| LocalStack | `scripts/localstack-up.sh`, ver [LOCALSTACK.md](LOCALSTACK.md) | Con licencia Base no se puede: falta AppSync y Cognito |
| Sandbox real | `scripts/smoke-sandbox.sh` | Usuarios, autorización por campo, IAM de las Lambdas, Polly, Bedrock |

Las funciones `check-doses` y `voice-brain` tienen la lógica en `logic.ts` (recibe el cliente de Data por parámetro) y el arranque en `handler.ts`, para poder probarlas sin AWS.

## Signos vitales (presión, pulso y peso)

- Modelo `VitalReading` (índice `elderId` + `measuredAt`). La cuidadora crea y lee; nunca actualiza ni borra, igual que `CareLog`.
- Lógica pura en `amplify/functions/shared/vitals.ts`: límites, clasificación, validación de captura, tendencia del peso y texto de la alerta. Pruebas en `scripts/vitals-tests.ts`.
- Límites por persona en `Elder.bpHighSystolic`, `bpHighDiastolic`, `bpLowSystolic`, `bpLowDiastolic` (los indica su médico; vacío = 140/90 y 90/60). Siempre urgente: >= 180 o >= 120 de diastólica, o < 80 de sistólica. Objetivo general de la guía AHA/ACC 2025: < 130/80, con metas individuales en personas mayores frágiles.
- Una lectura fuera de rango crea una `Alert` (DECISION o URGENT) desde `/hoy`. El SMS usa el tipo `PRESION` o `PESO` de `shared/sms-alert.ts` ("presion arterial muy alta 186/96").
- Peso: aviso si baja 5 % o más en ~30 días o sube 2 kg o más en una semana.
- `/hoy` marca la presión del día como pendiente hasta las 12:00 (CDMX) y como olvidada (rojo) después. El reporte diario incluye la sección "Presión y peso" y dice si no se tomó.
- La app no diagnostica: compara con los límites y avisa.

## Cuidados en cama y compañía

- Modelo `BedCareEvent` (índice `elderId` + `doneAt`), con `kind` = `POSTURA | PIEL | MOVILIZACION | COMPANIA`. La cuidadora crea y lee.
- Lógica pura en `amplify/functions/shared/bedcare.ts`; pruebas en `scripts/bedcare-tests.ts`.
- **Postura:** rotación lado derecho → boca arriba → lado izquierdo, cada `Elder.repositionHours` (2 o 3; vacío = 2), de 7:00 a 22:00 CDMX.
  - En `/hoy`: "toca" (ámbar) a la hora y "atrasado" (rojo) a los 30 min.
  - `check-doses` (cada 15 min, sin Lambda nueva) crea **una** alerta DECISION por atraso cuando pasan 60 min. No la repite hasta el siguiente cambio, y no avisa si nadie registró postura en 24 h.
- **Piel y cama** (diario): zonas de apoyo, crema, sábanas secas y sin arrugas. "Enrojecida que no se quita al presionar" o "herida" crea una alerta DECISION.
- **Movilización** (diario): partes movilizadas. Los ejercicios los indica su médico o fisioterapeuta.
- **Comer incorporada:** recordatorio fijo en `/hoy` y en el registro de comida (45° o más; seguir así 30 min).
- **Compañía:** actividades que anota la cuidadora, más las llamadas contestadas y los minutos escuchados del día.
- Lo diario sin registrar pasa a rojo a las 18:00. El reporte diario incluye "Cuidados en cama" y "Compañía".

## Aseo

Pestaña **Aseo** en `/hoy` (`src/components/Hygiene.tsx`), con la lógica en `amplify/functions/shared/hygiene.ts`. Se guarda como `BedCareEvent` con `kind = ASEO`: lo hecho va en `areas` (PANAL, PROTECTOR, ASEO_INTIMO, DENTADURA, PIES, BANO, ROPA, CABELLO, UNAS) y lo que se notó en `findings` (PIEL_IRRITADA, ORINA_OLOR, PIES_HERIDA, BOCA_LLAGA).

- **Pañal y protector de cama:** si no le da tiempo de ir al baño, hay que cambiarla en cuanto haga falta. Reloj como el de la postura: cada 2, 3 o 4 horas (`Elder.diaperHours`, 3 por defecto). Pasado ese tiempo se marca en "Ahora toca", y con una hora de atraso, de día, `check-doses` avisa a la familia una vez.
- **"Necesito que me cambien":** botón en la tableta, frase por voz y `NeedChangeIntent` en Alexa. Se guarda un `ASEO` con `findings = [PIDE_CAMBIO]`, aparece primero y en rojo en "Ahora toca" (también de noche) y la familia recibe un aviso DECISION. El aviso dice solo "pide que la cambien", no repite lo que dijo. No se repite en 15 minutos.
- **Dentadura** (2 veces al día), **pies** (diario, por la diabetes) y **baño** (cada 1, 2 o 3 días, `Elder.bathEveryDays`): olvidados desde las 18:00. Solo se insiste si la familia ya usa el registro de aseo.
- **Avisos:** herida en los pies, llagas o sangrado en la boca y orina con olor fuerte avisan a la familia ("conviene comentarlo con su médico"). La piel irritada solo da el consejo a la cuidadora.
- **Reporte diario:** frase "Aseo: …" en el resumen y sección "Aseo" en el correo, solo si hubo registros de aseo ese día.

## Plan de respaldo (cuidadora)

Para cuando la cuidadora de planta descansa o falta (`amplify/functions/shared/coverage.ts`):
- **Familia › Cuidadora y respaldo** (`src/components/Coverage.tsx`): los próximos 14 días. Se marca quién descansa y quién cubre cada día (`CareCoverage`). Un día con descanso y sin cobertura sale en rojo.
- **Ella pregunta** "¿mañana viene Rosa?", "¿quién me cuida el sábado?" o "¿hasta cuándo viene la cuidadora?" (tableta o Alexa, `ASK_CAREGIVER`, `caregiverReply`): se le contesta de tú con este calendario. Si un día no tiene quien la cubra, no se le asusta: "Tu familia está viendo quién te acompaña y te va a avisar".
- **Horario de la cuidadora** (Configuración › Equipo, `CareMember.workDays/workFrom/workTo`): días y horas en que viene (Rosa: lunes, miércoles y viernes de 9:00 a 16:00). Sin días, se supone que viene todos los días. Los días que no le tocan salen rayados ("No le toca a la cuidadora"): no son alerta, pero se puede anotar quién la acompaña. `onDuty` dice si está de turno ahora (para avisarle a ella lo práctico, ver el plan de "Necesito ayuda").
- **Por definir:** si ya se sabe que la cuidadora no va pero todavía no se confirma quién la cubre (puede tardar horas), se elige "Por definir (estamos buscando)" (`CareCoverage` `PENDIENTE`). El día sale en naranja punteado, no en verde: sigue sin cuidadora y el aviso se manda igual ("Sigue por definir quién la cubre"). Al elegir quién cubre, el "por definir" se borra solo.
- **Aviso:** desde las 8:00, `check-doses` avisa a la familia si hoy o mañana no hay quien la cuide (DECISION, uno por fecha). También aparece en "Ahora toca".
- **Pedir reemplazo:** un mensaje ya escrito, que la familia revisa, para las agencias o suplentes de confianza (`BackupContact`, en Configuración › Respaldo, con teléfono, correo y sitio web), por WhatsApp (`wa.me`), llamada o correo. La app no recomienda agencias ni envía mensajes por su cuenta. El mensaje no lleva padecimientos: la familia agrega lo que quiera.
- **Ficha para la cuidadora de reemplazo** (`/ficha`): medicinas por hora, alergias, padecimientos, rutina (pañal, postura, comer, dentadura, pies, baño, piel), qué hacer si algo pasa y contactos. Se imprime o se guarda como PDF, igual que el reporte para el médico.

## Noticias para Zulemom

Cumpleaños y noticias de la familia que le dicen su tableta y su Alexa (`FamilyNews`, lógica en `amplify/functions/shared/news.ts`):
- **Familia › Noticias para Zulemom** (`src/components/FamilyNews.tsx`): la familia y la cuidadora las escriben; solo la familia las borra. Un **cumpleaños** se repite cada año (el texto se arma solo, de tú: "Hoy, 16 de diciembre, es el cumpleaños de tu hijo Alejandro."; el 29 de febrero vale el 28 en años no bisiestos). Una **noticia** vale de un día a otro. El texto se dice tal cual, sin IA.
- **Una vez al día:** en su primera interacción desde las 11:30 (CDMX), así sabemos que está despierta. En la tableta, un toque o una tecla marca la interacción; cuando no hay nada importante en pantalla (la pregunta de la pastilla, una llamada, una voz), se llama a voiceBrain con `NEWS_TODAY`. En Alexa, al abrir la skill, después de la medicina y antes de la voz nueva de la familia.
- **Si pregunta** ("¿qué hay de nuevo?", "¿qué noticias hay?", botón "Noticias de hoy" o `NewsIntent`), `ASK_NEWS` se las repite a cualquier hora. "Las noticias" de la tele siguen siendo `ASK_TV_SCHEDULE`.
- **No repetir:** voice-brain guarda `toldOn` (la fecha en que se le dijo). Lo comparten la tableta y Alexa: si ya se la dijo una, la otra no la repite ese día.

## Cuenta de la tableta

La tableta junto a la cama tiene su propia cuenta, para que nadie le escriba contraseñas a la persona y para que no tenga la sesión de alguien de la familia (`amplify/functions/shared/tablet.ts`, Lambda `tablet-link`):
- **Vincular:** en **Configuración › Tableta**, el administrador genera un código de 8 caracteres (sin 0/O ni 1/I/L), que vence en 15 minutos (`TabletLink` PENDING). En la tableta se abre `/tableta`, que no pide iniciar sesión, y se escribe el código. `tablet-link` (Function URL, CORS solo la app) lo canjea una sola vez: crea un usuario de Cognito solo para esa tableta (`tableta-…@dispositivos.zulemom.invalid`, grupo **TABLET**, contraseña permanente de 32 caracteres al azar) y lo agrega al círculo en `caregiverMembers`. El código se reemplaza al usarse, así que no sirve dos veces.
- **Qué puede:** en los datos, lo mismo que la cuidadora (leer y crear donde ella crea; nunca editar Configuración). En la app, solo la pantalla de Zulemom (`TabletOnly` en `AppRoutes.tsx` manda cualquier otra ruta a `/zulemom`, y no hay "Salir"). Las operaciones de su pantalla (`voiceBrain`, `speak`, `voiceUrl`, `familyPhotos`) aceptan el grupo TABLET; las demás no.
- **Entra sola:** la tableta guarda su usuario y contraseña en el navegador. Cuando la sesión de Cognito vence, `App.tsx` vuelve a entrar sin pedir nada. Si la desvinculan, se borra lo guardado y vuelve a `/tableta`.
- **Desvincular** (`unlinkTablet`, solo el administrador): primero la quita de las listas del círculo (deja de ver los datos de inmediato) y después borra su usuario de Cognito.
- **La pantalla cabe completa**, de pie o acostada (probado en 800 × 1280 y 1280 × 800): los tamaños dependen de la altura de la pantalla, y mientras hay una pregunta abierta (la pastilla o "¿Qué necesitas?") solo se ven sus botones, "Hablar" y URGENCIA.
- Riesgo aceptado: quien tenga la tableta en la mano ve lo mismo que la cuidadora. Si se pierde, se desvincula desde Configuración.

## Foto de cada medicina

Para encontrar la pastilla rápido (la caja o la pastilla misma):
- **Medicinas › Agregar foto** (`src/components/MedicationPhoto.tsx`): solo la familia. Se prepara igual que las fotos de la familia (se endereza, 1600 px, sin GPS) y se sube a `medication-photos/<identityId>/<medicationId>-<uuid>.jpg`.
- **`setMedicationPhoto` / `removeMedicationPhoto`** (media-url): validan la clave (carpeta, `.jpg` y el id de la medicina en el nombre) y revisan el archivo en S3: que exista, que empiece como JPEG (`FF D8 FF`, leyendo solo los primeros 16 bytes) y que pese 2 MB o menos; si no, lo borran y avisan. Luego guardan `Medication.photoKey` y borran el archivo anterior. `photoKey` tiene una regla por campo de solo lectura: la familia no lo escribe directo, solo la Lambda.
- **Se ve** en Medicinas, en "Ahora toca" (en lugar del ícono), en la ficha para la cuidadora de reemplazo y en la guía del pastillero, con URLs firmadas de una hora (`medicationPhotos`). La cuidadora las ve pero no las cambia.
- Quitar a la persona borra también estas fotos.

## Pastillero semanal

Para la familia que acomoda las pastillas en un pastillero de 7 cajitas (un color por día) con mañana, tarde y noche (`amplify/functions/shared/pastillero.ts`):
- **Activarlo:** Medicinas › Pastillero (`Elder.pillbox`). Colores de la casa: domingo rosa, lunes naranja, martes amarilla, miércoles verde, jueves azul claro, viernes azul, sábado morada.
- **Compartimento de cada hora:** por omisión sale de la hora (mañana antes de las 12:00, tarde de 12:00 a 18:00, noche desde las 18:00). Al editar la medicina se puede elegir otro o "fuera del pastillero" (gotas, insulina). Se guarda en `Medication.compartments`, en el mismo orden que `schedule` (`''` = según la hora).
- **Dónde se ve:** en "Ahora toca" (cajita del día con su color y compartimento), en la ficha para la cuidadora de reemplazo y en la **guía para llenarlo** (`/pastillero`, imprimible: qué va en cada compartimento y lo que va fuera).
- **La pregunta de la pastilla** (tableta y Alexa, `findDoseToAsk`): si todas las pastillas de esa hora van en el mismo compartimento, "Zulemom, es hora de tus pastillas de la tarde (Losartán y Metformina), en la cajita del jueves. ¿Ya te las tomaste?". Si alguna va fuera del pastillero, o sin pastillero, la pregunta de siempre.

## "Necesito ayuda" (preguntar, avisar a quien corresponde y "Ya voy")

Lógica en `amplify/functions/shared/help.ts`; aviso en `alert-notifier`; enlace en `help-ack`.

1. **Preguntar:** "necesito ayuda" sin más hace que la tableta o Alexa pregunten "¿Qué necesitas? ¿Algo, como tu pomada o agua? ¿Te sientes mal? ¿O es urgente?" (acción `HELP_ASK`). En la tableta salen tres botones con una cuenta de 20 segundos. "Auxilio", "es urgente", una señal de alarma o el botón URGENCIA no preguntan: avisan de inmediato.
2. **Ante la duda, urgente:** si no contesta (la tableta llega a 0, o Alexa cierra la sesión: `SessionEndedRequest`), o no se le entiende, es URGENTE. "No, nada" cancela.
3. **A quién se avisa** (`Alert.need` y `Alert.routeTo`):
   - **ALGO** (la pomada, agua): `TURNO`, a la cuidadora que está de turno según su horario y los descansos de hoy (`onDuty`), aunque no tenga los SMS encendidos. Se programa una revisión a los 5 minutos (EventBridge Scheduler, de una sola vez, `zc-ayuda-<alertId>`). Si nadie contestó "Ya voy", se avisa a la familia: "Rosa no contestó…". Si no hay nadie de turno, va directo a la familia.
   - **MAL** o **URGENTE**: `TODOS`, a la familia (según sus avisos; URGENT ignora las horas de silencio) y a la cuidadora de turno.
   - Los avisos de ayuda no tienen límite de frecuencia: un pedido de ayuda nunca se calla.
4. **"Ya voy":** cada SMS lleva un enlace propio, `<APP_URL>/voy/<token>`. El token es el id aleatorio del `NotificationLog` de ese SMS (120 bits) y vence en 24 horas. La página no pide iniciar sesión. Al abrirla solo muestra de qué se trata, porque los teléfonos abren los enlaces solos para la vista previa; "Ya voy" se anota al tocar el botón (POST a la Function URL `help-ack`, CORS solo para la app). La tableta revisa cada 20 segundos y le dice "Rosa ya viene en camino."; Alexa se lo dice al abrir la skill (`ackTold`).

## Reporte para el médico (PDF)

`/reporte?dias=1|7|14|30` (`src/pages/Reporte.tsx`), con el contenido armado en `amplify/functions/shared/medical-report.ts`. Se abre desde Análisis y desde Configuración. Trae:
- **Datos de la persona:** nombre completo, edad, padecimientos, alergias y médico.
- **Medicinas:** el apego de cada una (tomadas, no quiso, sin registro; las pendientes no cuentan).
- **Presión, pulso y peso:** promedio, mínimas, máximas y las que salieron de los límites.
- **Alimentación, líquidos y sueño;** baño, orina, señales y dolor; cuidados en cama y aseo.
- **Lo que conviene comentar:** las reglas de `/analisis`.
- **Avisos a la familia,** y renglones para las indicaciones del médico.
- **Gráficas:** de presión y de comidas, si el periodo es de 7 días o más.

El PDF lo hace el navegador: "Descargar o imprimir" abre su ventana de impresión, donde se elige "Guardar como PDF". No hay librería de PDF ni servidor. El texto se puede seleccionar, las gráficas SVG salen nítidas y funciona en computadora, iPhone y Android. Los estilos `@media print` quitan el encabezado, el menú y la barra del demo. El reporte sale en el idioma de la pantalla (`buildMedicalReport` recibe `lang`). No diagnostica: resume lo registrado.

## Análisis de hábitos (`/analisis`)

- `CareLog.type` suma `SLEEP | BOWEL | URINE | SIGN` con los campos `sleepHours`, `sleepQuality`, `bowelType` (Bristol), `blood`, `strain`, `urine` y `sign`. Las opciones y avisos están en `shared/quicklog.ts` (`logAlert`, `logAdvice`).
- `shared/insights.ts`: `daySeries` (una fila por día para las gráficas) e `insights` (observaciones por reglas, ordenadas rojo → ámbar → verde). Es puro y no tiene IA.
- Gráficas: `src/components/Chart.tsx`, SVG sin dependencias (líneas y barras). Se dibujan al ancho real con `ResizeObserver` para que el texto no se encoja en el celular. Incluyen la tabla de datos en `<details>`.
- Reglas, umbrales y fuentes: `docs/ANALISIS.md`.

## Dar de baja a una persona

Configuración › Personas › "Dar de baja" (`BajaPersona.tsx`, solo el administrador; reemplaza al antiguo "Quitar"). Libera un lugar de los 3.

1. **Motivo** (obligatorio): falleció, ya no necesita cuidado en casa, u otro motivo.
2. **Aviso y copia:** dice qué se borra y que ya no estará disponible en la app, y ofrece bajar un ZIP solo de esa persona (`exportCircleData(..., { elderId })`: tablas, `datos.json`, fotos, voces, fotos de medicinas y su foto de perfil; sin el equipo ni lo de otras personas). Hay que bajar la copia o marcar que se continúa sin ella.
3. **Confirmación:** escribir "Si entiendo" (no se puede pegar). `removeElder` exige el motivo y la frase en el servidor, borra a la persona con todo lo suyo (incluida su foto) y anota en el historial "dio de baja a X (motivo)", sin más detalle. No se puede dar de baja a la única persona del círculo.

## Memorial

Para una persona que falleció. Se ofrece al darla de baja (motivo "Falleció"), porque la baja borra todo lo suyo.

- **Qué lleva:** su nombre y años, la fecha (opcional), unas palabras de la familia, hasta 12 fotos elegidas entre las de la familia, su foto de perfil, mensajes de otros familiares y velas.
- **Cómo se guarda:** modelo `Memorial` (solo lo escriben las Lambdas; la familia lo lee). Las fotos elegidas se COPIAN a `memorials/<círculo>/<uuid>.jpg` antes de la baja, y solo las que son de esa persona y de `family-photos/` (nunca una clave que mande la pantalla). Si una copia falla, se borran las ya hechas y no se crea nada ni se da de baja.
- **Operaciones** (en `media-url/memorial.ts`): `buildMemorial`, `setMemorialShared`, `editMemorial` (corrige texto y fotos; el enlace, los mensajes y las velas no cambian) y `removeMemorial` solo el administrador; `addMemorialTribute` cualquier miembro del círculo; `pinMemorialTribute` (destacar un mensaje, uno a la vez) solo el administrador; `removeMemorialTribute`, el administrador o quien lo escribió; `memorialView`, la familia.
- **Cuánto dura:** vive con el círculo. Se borra cuando el administrador lo borra o al eliminar la cuenta (`deleteCircle` borra sus fotos y registros).
- **Dónde se ve:** Familia › Memoriales (aparece solo si hay alguno).
- **Compartir:** cada memorial tiene un enlace `/memorial/<token>` (24 bytes al azar) que se abre **sin iniciar sesión**. La Lambda `memorial-public` (Function URL, CORS solo la app) devuelve el memorial con fotos firmadas, sin el token y sin quién escribió cada mensaje; si el enlace está apagado o el token no existe, responde lo mismo (no revela cuál). El administrador lo enciende o apaga; la familia lo copia, lo manda por WhatsApp o con el menú de compartir del teléfono. No se indexa (`customHttp.yml`: `X-Robots-Tag` y `Referrer-Policy`, y `meta robots`).
- **Velas:** quien abre el enlace puede encender una por día. Se guarda un resumen irreversible del visitante (no su identificador), hasta 300 velas recientes y un tope de 200 por día por memorial. No hay nombres ni textos de visitantes, para no tener que moderar.

## Caché de la voz de la tableta

`speak` (Lambda) convierte texto en voz con Amazon Polly (neural, es-MX, voz Mia) para la tableta; en el Echo habla Alexa y no cuesta nada. Como casi todo lo que la tableta dice se repite, `speak/logic.ts` guarda cada frase en S3 con el SHA-256 de su texto y de la voz como nombre (`speech-cache/<hash>.mp3`) y la reutiliza: una frase repetida no vuelve a pagarse a Polly.

- La clave depende del texto normalizado (sin espacios de más, máximo 400 caracteres) y de la voz.
- Si la caché falla (lectura o escritura), se habla igual: nunca se deja a la persona sin voz por un problema de ahorro.
- Los archivos vencen solos a los 30 días (regla del bucket), porque una frase puede nombrar a la persona o una medicina.
- Cada llamada deja `speak cache hit` o `speak cache miss` en CloudWatch: ahí se mide el porcentaje real de aciertos.

## Foto de la persona

Opcional, en Configuración › Datos de la persona (`ElderPhotoControl`). Sirve para que quien llega a cuidar sepa de antemano a quién va a atender, y para el memorial. Se ve en Hoy y en la Ficha para la cuidadora de reemplazo.

- Se prepara en el navegador igual que las demás fotos (se endereza, se reduce y pierde la ubicación GPS), se sube a `elder-photos/<identidad>/<elderId>-<uuid>.jpg` y `media-url` la liga a la persona: `setElderPhoto` y `removeElderPhoto` solo las hace el administrador; `elderPhoto` la entrega con URL firmada de 1 hora a los miembros del círculo.
- El servidor revisa que la clave sea de esa carpeta y lleve el id de la persona, y que el archivo sea un JPEG de menos de 2 MB. Cambiarla o quitarla borra el archivo anterior.
- Al quitar a la persona o eliminar la cuenta, su foto se borra también.

## Personas por círculo

Un círculo cuida como máximo **3 personas** (`MAX_ELDERS_PER_CIRCLE` en `shared/elder-validation.ts`), porque cada una suma medicinas, tableta, enlaces de Alexa y revisiones cada 15 minutos. Se aplica en el servidor (`saveElder`, al registrar) y en Configuración › Personas, que muestra "n de 3" y desactiva "Agregar otra persona" al llegar. Quitar a una persona libera el lugar. Es una sola constante: para residencias o instituciones se definiría otro plan.

## Encabezado y navegación

`src/components/Layout.tsx`.

- **Pantalla ancha (52rem o más):** una sola fila. Logo, las cuatro pestañas diarias (Hoy, Familia, Medicinas, Análisis) y "Modo <persona>" en color de marca, porque es otra pantalla (la de ella). A la derecha, un menú de usuario con Mi cuenta, Configuración (solo administrador), Ayuda, Idioma y Cerrar sesión. Entre 52 y 84rem se quitan íconos, el nombre de la marca y la etiqueta de rol para que todo quepa.
- **Celular y tableta vertical:** barra superior con el logo y un botón de menú (hamburguesa) que abre un panel (`<dialog>` modal: foco atrapado, Escape cierra) con todo; y una barra inferior con las cuatro pestañas diarias, al alcance del pulgar.
- **"Modo <persona>"** usa el nombre corto de la persona elegida ("Modo Abue Cleo"; en inglés "Abue Cleo's tablet") y se acorta con "…". Por eso "Cómo la llamamos" admite hasta 24 caracteres (`shared/elder-validation.ts`); el nombre completo, hasta 100.
- La ruta sigue siendo `/zulemom`; "Zulemom Care" es el nombre de la aplicación y no cambia.

## Regla de UX para formularios

Vale para todos los formularios (texto completo en `.kiro/steering/formularios.md`): agregar o editar un registro de una lista se hace en una ventana modal; se valida antes de enviar (obligatorios, largo, formato, caracteres) con el error junto al campo; el servidor repite las mismas reglas desde un módulo compartido (`shared/*-validation.ts`); y al guardar siempre hay progreso (botón bloqueado con indicador) y resultado (`FormStatus`, anunciado a lectores de pantalla). Componentes compartidos: `Modal`, `Field`, `SubmitButton`, `FormStatus`.

Todo formulario que agrega o edita datos abre en la ventana, también los de una sola persona o cuenta (Datos de la persona, Mi cuenta, registrar a una persona): la página muestra un resumen o un botón. Ya cumplen: Equipo de cuidado, Medicinas, Datos de la persona, Registrar a una persona, Mi cuenta (nombre), Noticias, Contactos del teléfono, Respaldo (agencias), Librero de libros, Tele, Fotos y voces. Con la excepción prevista en la regla (buscadores y captura rápida), el buscador de libros libres, Presión y peso, Cobertura (por día) y el código de la tableta no usan modal pero sí validan antes de enviar con el error junto al campo y avisan el progreso y el resultado. Cobertura también valida en el servidor (`saveCoverage`). **No pasan por el servidor, a propósito:** el registro rápido de Hoy (comida, líquidos, ánimo, sueño, baño, señales), postura, pañal, aseo, compañía y las tomas; son botones de opciones cerradas y hoy la pantalla crea la alerta de la familia en el mismo paso, así que moverlos es un cambio de la parte más delicada que conviene hacer con pruebas en AWS (ver `docs/PENDIENTES.md`). Presión y peso valida por campo en la pantalla (`shared/vitals.ts`), pero tampoco repite sus reglas en el servidor por la misma razón. Reglas de la persona en `shared/elder-validation.ts`; las demás, en `shared/*-validation.ts` (member, medication, news, phone-contact, backup, book, tv, coverage, media).

**Mensajes de permisos.** `src/lib/friendlyError.ts` traduce los rechazos del servidor ("No autorizado", "Solo el administrador…", "Not Authorized…") a un mensaje que dice qué pasó y qué hacer. La familia que no administra ve Configuración con un aviso que nombra a quien administra (`AdminOnlyNotice`).

## Equipo de cuidado: formulario, filtros y límite

Configuración › Equipo (`src/components/CareTeam.tsx`).

- **Ventana modal** (`Modal.tsx`, elemento `<dialog>` nativo) para agregar o editar: atrapa el foco, se cierra con Escape o el fondo y deja el cursor en el primer campo. Los avisos de la lista (invitado, desactivado) salen arriba, no al final.
- **Se valida antes de enviar** (`shared/member-validation.ts`, una sola fuente): nombre y correo obligatorios (marcados con *), nombre solo con letras, espacios, punto, apóstrofo y guion (2 a 80), parentesco hasta 40, correo válido de uno solo y **no repetido** en el círculo (sin importar mayúsculas; en otro círculo sí se puede repetir; `findDuplicateEmail`, se vuelve a comprobar en `saveMember` y en `inviteCareMember`; si el correo es de alguien inactivo, el mensaje pide reactivarlo), teléfono con + y país (se normaliza quitando espacios y guiones), horario con las dos horas y la salida después de la llegada. Cada error sale junto a su campo. La Lambda `circle-write` aplica las mismas reglas, porque la pantalla se puede saltar.
- **Guardando:** el botón muestra un indicador y se bloquea para no enviar dos veces.
- **Filtros:** Todos, Familia, Cuidadoras e Inactivos, con contador, y búsqueda por nombre o correo.
- **Límite: 30 miembros activos por círculo**, en el servidor (`saveMember`, al agregar y al reactivar). Los inactivos no cuentan. Razón: cada invitación escribe en todos los registros del círculo y crea una cuenta y un correo.
- **Permisos:** `src/lib/friendlyError.ts` convierte el rechazo del servidor en "No puede hacer esto porque no tiene permisos de administrador del círculo".

## Exportar tus datos

Configuración › Administrador, encima de "Eliminar la cuenta". Solo el administrador (también funciona en el demo).

- Se arma en el navegador, sin dependencias nuevas: `src/lib/exportData.ts` lee las tablas del círculo (con `listAll`), baja fotos, voces y fotos de medicinas con las URLs firmadas de siempre, y `src/lib/zip.ts` escribe un ZIP sin compresión.
- El ZIP trae `datos.json`, tablas CSV (medicinas, tomas, mediciones, bitácora, cuidados, alertas, equipo, historial), `LEEME.txt` y las carpetas `fotos/`, `voces/`, `medicinas/`. El LEEME lista los archivos que no se pudieron bajar.
- No incluye `AlexaLink`, `TabletLink` ni campos secretos.
- Los CSV se protegen contra inyección de fórmulas (apóstrofo al inicio si empieza con `=`, `+`, `-`, `@`), salvo números y teléfonos.
- La lógica pura está en `amplify/functions/shared/export-data.ts` (`scripts/export-tests.ts`).

## Separar y borrar el proyecto

- **Etiqueta:** todo recurso de las pilas lleva `project=zulemom-care` (`amplify/backend.ts`). Así se ve en Tag Editor y en Cost Explorer (activar la etiqueta en Billing → Cost allocation tags).
- **Nada se retiene:** tablas, Cognito y buckets tienen `DeletionPolicy: Delete`, y los buckets se vacían solos. Ningún recurso tiene protección contra borrado.
- **Logs:** cada Lambda declara `logging: { retention: '1 month' }`, que crea su log group dentro de la pila. Sin eso, Lambda lo crea por fuera, sin vencimiento, y queda huérfano al borrar.
- **Borrar:**
  - Una rama desplegada se borra desde la consola de Amplify (la app o la rama).
  - Un sandbox se borra con `npx ampx sandbox delete`.
  - Después, `scripts/aws-leftovers.sh` (solo lectura) lista lo que haya quedado con la etiqueta o con nombres del proyecto.
- **Auditoría de etiquetas (después de desplegar):** `python3 scripts/aws_tag_audit.py --app-id <id>` revisa cada recurso de las pilas (incluidas las anidadas) más la app de Amplify, el remitente de SES y el Sender ID de SMS. Con `--apply` agrega la etiqueta a lo que falte. Las tablas de DynamoDB reciben la etiqueta del administrador de tablas de Amplify, que copia las etiquetas de su Lambda.
- **Inventario de toda la cuenta:** `python3 scripts/aws_account_inventory.py` (solo lectura, todas las regiones) marca huérfanos, pilas rotas, recursos sin uso en 30 días y los que cobran fijo, y suma el costo por servicio y región.
- **Queda fuera de las pilas (se borra a mano si ya no se usa):** remitente de SES, Sender ID y números verificados de SMS, acceso a modelos de Bedrock, la skill de Alexa y el bootstrap de CDK (compartido por todos los proyectos de la cuenta).
