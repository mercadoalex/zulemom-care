import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { checkDoses } from '../functions/check-doses/resource';
import { parsePrescription } from '../functions/parse-prescription/resource';
import { voiceBrain } from '../functions/voice-brain/resource';
import { speak } from '../functions/speak/resource';
import { alexaHandler } from '../functions/alexa-handler/resource';
import { mediaUrl } from '../functions/media-url/resource';
import { freeBooks } from '../functions/free-books/resource';
import { phoneBridge } from '../functions/phone-bridge/resource';
import { phoneAuthorizer } from '../functions/phone-authorizer/resource';
import { inviteMember } from '../functions/invite-member/resource';
import { removeElder } from '../functions/remove-elder/resource';
import { dailyReport } from '../functions/daily-report/resource';
import { alertNotifier } from '../functions/alert-notifier/resource';
import { notificationPrefs } from '../functions/notification-prefs/resource';
import { helpAck } from '../functions/help-ack/resource';
import { memorialPublic } from '../functions/memorial-public/resource';
import { tabletLink } from '../functions/tablet-link/resource';
import { circleWrite } from '../functions/circle-write/resource';
import { deleteCircle } from '../functions/delete-circle/resource';
import { DAILY_SUMMARY_MAX_TOKENS, DAILY_SUMMARY_PROMPT } from '../functions/shared/summary-prompt';

/**
 * Modelo de autorización (detalle en docs/ARCHITECTURE.md):
 *
 * Cada registro lleva dos listas de miembros del CareCircle:
 *   - familyMembers:    acceso completo (FAMILY).
 *   - caregiverMembers: acceso limitado (CAREGIVER).
 * Los valores son identidades de Cognito en formato "sub::username".
 * Las listas se copian del CareCircle al crear cada registro hijo.
 *
 * Los grupos de Cognito FAMILY / CAREGIVER son el rol global y se usan en la UI
 * y en las operaciones sin registro (p. ej. parsePrescription). No se usan como regla
 * por modelo porque darían acceso a TODOS los círculos.
 */
/**
 * Autorización por CAMPO (field-level). Una regla de campo REEMPLAZA a la del modelo para ese campo.
 * Se usa para que un CAREGIVER, que a nivel de modelo puede crear o actualizar ciertos registros,
 * NUNCA pueda cambiar las listas de miembros ni los campos estructurales (a quién pertenece el registro,
 * qué elder, qué medicina, a qué hora). Sin esto, quien tiene `update` podría reasignar
 * familyMembers y darse acceso de familia. Ver docs/ARCHITECTURE.md.
 *
 *  - careRead:   familia CRUD; cuidador solo lee.
 *  - careCreate: familia CRUD; cuidador lee y puede fijarlo al CREAR el registro (necesita copiar
 *                las listas de miembros), pero no cambiarlo después.
 */
type FieldAllow = Parameters<Parameters<ReturnType<typeof a.string>['authorization']>[0]>[0];
const careRead = (allow: FieldAllow) => [
  allow.ownersDefinedIn('familyMembers'),
  allow.ownersDefinedIn('caregiverMembers').to(['read']),
];
const careCreate = (allow: FieldAllow) => [
  allow.ownersDefinedIn('familyMembers'),
  allow.ownersDefinedIn('caregiverMembers').to(['read', 'create']),
];

/** Modelos donde el cuidador solo lee. */
const members = {
  familyMembers: a.string().array().authorization(careRead),
  caregiverMembers: a.string().array().authorization(careRead),
};
/**
 * Modelos donde la familia SOLO lee (Elder, CareMember, NotificationPreference): todo cambio pasa por una Lambda que
 * comprueba quién llama (circle-write: administrador; notification-prefs: administrador o el propio miembro).
 * Las listas de miembros las cambian solo las Lambdas de invitación (por IAM).
 */
const readOnly = (allow: FieldAllow) => [
  allow.ownersDefinedIn('familyMembers').to(['read']),
  allow.ownersDefinedIn('caregiverMembers').to(['read']),
];
const membersReadOnly = {
  familyMembers: a.string().array().authorization(readOnly),
  caregiverMembers: a.string().array().authorization(readOnly),
};
/** Modelos donde el cuidador puede crear registros (debe poder fijar las listas al crear). */
const membersCreate = {
  familyMembers: a.string().array().authorization(careCreate),
  caregiverMembers: a.string().array().authorization(careCreate),
};

/**
 * Administrador del círculo (uno solo: quien lo registró). Se fija al crear el círculo (la regla exige que sea la identidad
 * de quien lo crea) y después solo se lee; ceder el papel pasa por transferAdmin, que comprueba al administrador actual.
 */
const adminField = (allow: FieldAllow) => [
  allow.ownerDefinedIn('adminIdentity').to(['read', 'create']),
  allow.ownersDefinedIn('familyMembers').to(['read']),
  allow.ownersDefinedIn('caregiverMembers').to(['read']),
];
/**
 * Campos del círculo: se fijan al CREARLO (quien lo registra) y después solo se leen. Ceder el papel de administrador
 * pasa por transferAdmin (circle-write); las listas de miembros las cambian las Lambdas de invitación (por IAM).
 */
const circleFields = (allow: FieldAllow) => [
  allow.ownersDefinedIn('familyMembers').to(['read', 'create']),
  allow.ownersDefinedIn('caregiverMembers').to(['read']),
];
const circleMembers = {
  familyMembers: a.string().array().authorization(circleFields),
  caregiverMembers: a.string().array().authorization(circleFields),
};

const schema = a
  .schema({
    CareCircle: a
      .model({
        // Con una regla de campo en el modelo, Amplify exige reglas en los campos requeridos: las mismas del modelo.
        name: a.string().required().authorization((allow) => [...circleFields(allow), allow.ownerDefinedIn('adminIdentity').to(['read', 'create'])]),
        // "sub::username" del administrador. Los círculos viejos no lo tienen: entonces es familyMembers[0], quien lo
        // registró (ver circleAdmin en amplify/functions/shared/membership.ts).
        adminIdentity: a.string().authorization(adminField),
        ...circleMembers,
      })
      .authorization((allow) => [
        // Crear un círculo: solo el grupo FAMILY. Después se lee y nada más: cambiar o borrar el círculo no se puede
        // desde la API (ceder el papel pasa por transferAdmin; los miembros, por las Lambdas de invitación).
        allow.group('FAMILY').to(['create']),
        allow.ownersDefinedIn('familyMembers').to(['read']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    Elder: a
      .model({
        careCircleId: a.id().required(),
        name: a.string().required(),
        // Cómo la app se dirige a ella (saludos, respuestas de voz, avisos). Si falta, se usa `name`.
        displayName: a.string(),
        fullName: a.string(),
        birthYear: a.integer(),
        healthConditions: a.string(),
        allergies: a.string(),
        doctorName: a.string(),
        doctorPhone: a.string(),
        emergencyContacts: a.ref('EmergencyContact').array(),
        notes: a.string(),
        // true: solo suena la tableta para contactos con allowlisted; el resto se desvía al teléfono normal o buzón.
        phoneAllowlistOnly: a.boolean().default(false),
        // Límites de presión para avisar (los indica su médico). Vacíos = valores por defecto de shared/vitals.ts.
        bpHighSystolic: a.integer(),
        bpHighDiastolic: a.integer(),
        bpLowSystolic: a.integer(),
        bpLowDiastolic: a.integer(),
        // Cambio de postura cada 2 o 3 horas (lo indica su médico). Vacío = 2. Ver shared/bedcare.ts.
        repositionHours: a.integer(),
        // Aseo (shared/hygiene.ts): cambio de pañal cada 2, 3 o 4 horas si no se sabe antes (vacío = 3) y baño completo
        // cada 1, 2 o 3 días (vacío = 2).
        diaperHours: a.integer(),
        bathEveryDays: a.integer(),
        /** La familia usa pastillero semanal (mañana, tarde y noche; un color por día). Ver shared/pastillero.ts. */
        pillbox: a.boolean(),
        /** Cómo se le habla a la persona (la voz de la tableta y de Alexa, los recordatorios). Vacío = de tú. Ver shared/address.ts. */
        address: a.enum(['TU', 'USTED']),
        /** Foto de la persona: `elder-photos/<identityId>/<elderId>-<uuid>.jpg`. La escribe media-url (setElderPhoto / removeElderPhoto, solo el administrador). */
        photoKey: a.string(),
        ...membersReadOnly,
      })
      .secondaryIndexes((i) => [i('careCircleId')])
      // La familia solo lee: crear y cambiar pasa por saveElder (circle-write); borrar, por removeElder.
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers').to(['read']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /**
     * Miembro del equipo de cuidado (familia o cuidadora). Solo FAMILY puede crear/editar/desactivar
     * (misma autorización que el resto de los modelos de configuración). Ver docs/ARCHITECTURE.md
     * para el mapeo miembro -> usuario de Cognito (inviteCareMember).
     */
    CareMember: a
      .model({
        careCircleId: a.id().required(),
        displayName: a.string().required(),
        role: a.enum(['FAMILY', 'CAREGIVER']),
        relationship: a.string(), // "hijo", "hija", "cuidadora"...
        email: a.string(),
        phoneE164: a.string(),
        active: a.boolean().default(true),
        /** Sub de Cognito del usuario que se le dio con la invitación; lo liga a la identidad "sub::username". */
        cognitoSub: a.string(),
        /** Cuándo se mandó la última invitación (inviteCareMember). */
        invitedAt: a.datetime(),
        /**
         * Cuándo respondió la persona a la invitación: la primera vez que entró a la app con la contraseña del correo
         * (lo escribe markVerified, desde su propia sesión). Sin esto, la pantalla del equipo dice "No verificado".
         * Al volver a mandarle una contraseña temporal se borra; si ya tenía cuenta propia, se marca de una vez.
         */
        verifiedAt: a.datetime(),
        /** Horario de una cuidadora: días (0 = domingo) y horas "HH:mm" en CDMX. Sin días, viene todos los días. */
        workDays: a.integer().array(),
        workFrom: a.string(),
        workTo: a.string(),
        ...membersReadOnly,
      })
      .secondaryIndexes((i) => [i('careCircleId')])
      // La familia solo lee: agregar y cambiar pasa por saveMember y renameMe (circle-write); el acceso, por inviteCareMember.
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers').to(['read']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /**
     * Preferencias de aviso de UN miembro del equipo (correo diario, SMS de alertas, horas de silencio).
     * Separado de CareMember porque CareMember solo lo edita la familia y cada quien debe poder cambiar las suyas
     * (también la cuidadora). Como una cuidadora no puede escribir aquí, TODO cambio pasa por la mutación
     * saveNotificationPrefs, que comprueba en el servidor que quien llama sea el administrador o el propio miembro
     * (CareMember.cognitoSub = su sub). Así nadie puede activar avisos a otra persona. Horas "HH:mm" en America/Mexico_City.
     */
    NotificationPreference: a
      .model({
        careCircleId: a.id().required(),
        memberId: a.id().required(), // CareMember.id
        dailyEmail: a.boolean().default(false),
        smsAlerts: a.boolean().default(false),
        quietStart: a.string(), // "22:00"; sin horas de silencio si falta alguna de las dos
        quietEnd: a.string(), // "07:00"
        /** Idioma del correo diario de esa persona: 'es' (por omisión) o 'en'. */
        language: a.string(),
        ...membersReadOnly,
      })
      .secondaryIndexes((i) => [i('careCircleId'), i('memberId')])
      // Solo se lee; todo cambio pasa por saveNotificationPrefs.
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers').to(['read']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /**
     * Registro de avisos enviados a la familia (correo diario y SMS de alertas), también los que no se enviaron
     * (límite de frecuencia, horas de silencio, error). Lo escriben las Lambdas daily-report y alert-notifier;
     * la familia lo lee en /familia ("Notificaciones enviadas"). `to` va enmascarado. También sirve de memoria
     * del límite de 1 SMS por tipo de alerta y persona mayor cada 10 min.
     */
    NotificationLog: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        memberId: a.id(),
        memberName: a.string().required(),
        channel: a.enum(['EMAIL', 'SMS']),
        // SENT: enviado. SIMULATED: modo demo. SKIPPED: no se envió a propósito (ver detail). FAILED: error del proveedor.
        status: a.enum(['SENT', 'SIMULATED', 'SKIPPED', 'FAILED']),
        kind: a.string().required(), // "DAILY_REPORT" o la clave de límite de un SMS: "<severidad>:<tipo>"
        severity: a.string(),
        alertId: a.id(),
        text: a.string().required(),
        to: a.string(), // destino enmascarado
        detail: a.string(),
        sentAt: a.datetime().required(),
        familyMembers: a.string().array(),
      })
      .secondaryIndexes((i) => [i('elderId').sortKeys(['sentAt'])])
      .authorization((allow) => [allow.ownersDefinedIn('familyMembers').to(['read'])]),

    /**
     * Historial de cambios de la familia: quién cambió qué y cuándo ("Gaby cambió la dosis de Losartán: 50 mg → 100 mg").
     * Lo escriben solo las Lambdas (circle-write), junto con el cambio, así que no se puede cambiar sin que quede
     * anotado. La familia lo lee en /familia/historial. El texto no lleva teléfonos, correos ni datos de salud.
     */
    ChangeLog: a
      .model({
        careCircleId: a.id().required(),
        actorName: a.string().required(),
        actorSub: a.string(),
        kind: a.string().required(), // MEDICINA | PERSONA | EQUIPO
        about: a.string(), // la persona mayor, si aplica
        text: a.string().required(),
        /** El mismo cambio en inglés (la pantalla muestra el del idioma de quien mira). Los registros viejos no lo tienen. */
        textEn: a.string(),
        at: a.datetime().required(),
        familyMembers: a.string().array(),
      })
      .secondaryIndexes((i) => [i('careCircleId').sortKeys(['at'])])
      .authorization((allow) => [allow.ownersDefinedIn('familyMembers').to(['read'])]),

    /**
     * Memorial de una persona que falleció. Se crea al darla de baja (buildMemorial, media-url) y vive con el círculo: se
     * borra con la cuenta o cuando el administrador lo borra. Las fotos son COPIAS en `memorials/<círculo>/` (la baja borra
     * las originales). `shareToken` es la clave del enlace público (24 bytes al azar). La familia solo lee; todo cambio pasa
     * por las Lambdas. `tributes`: mensajes de la familia; `candles`: velas de quien abre el enlace.
     */
    Memorial: a
      .model({
        careCircleId: a.id().required(),
        name: a.string().required(),
        fullName: a.string(),
        birthYear: a.integer(),
        deathDate: a.string(),
        message: a.string(),
        photoKeys: a.string().array(),
        profilePhotoKey: a.string(),
        shareToken: a.string().required(),
        shared: a.boolean().default(true),
        tributes: a.json(),
        candles: a.json(),
        candleCount: a.integer().default(0),
        familyMembers: a.string().array(),
      })
      .secondaryIndexes((i) => [i('careCircleId'), i('shareToken')])
      .authorization((allow) => [allow.ownersDefinedIn('familyMembers').to(['read'])]),

    Medication: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        name: a.string().required(),
        dose: a.string(),
        instructions: a.string(),
        /** Para qué es, en palabras sencillas y con artículo: "la presión", "el azúcar". Se usa al preguntarle en voz alta. */
        purpose: a.string(),
        schedule: a.string().array(), // horas "HH:mm"
        /**
         * Foto de la caja o la pastilla, para encontrarla rápido: `medication-photos/<identityId>/<medicationId>-<uuid>.jpg`.
         * Solo la escribe media-url (setMedicationPhoto / removeMedicationPhoto), que valida la clave y borra la anterior;
         * la familia y la cuidadora la ven con URLs firmadas (medicationPhotos).
         */
        photoKey: a.string().authorization((allow) => [allow.ownersDefinedIn('familyMembers').to(['read']), allow.ownersDefinedIn('caregiverMembers').to(['read'])]),
        /** Compartimento del pastillero de cada hora, en el orden de `schedule`: MANANA, TARDE, NOCHE, FUERA o '' (según la hora). */
        compartments: a.string().array(),
        active: a.boolean().default(true),
        sourcePrescriptionKey: a.string(),
        ...membersReadOnly,
      })
      .secondaryIndexes((i) => [i('elderId')])
      // La familia solo lee: agregar y cambiar pasa por saveMedication (circle-write), que lo anota en el historial.
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers').to(['read']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    DoseEvent: a
      .model({
        careCircleId: a.id().required().authorization(careCreate),
        medicationId: a.id().required().authorization(careCreate),
        elderId: a.id().required().authorization(careCreate),
        scheduledAt: a.datetime().required().authorization(careCreate),
        status: a.enum(['TAKEN', 'REFUSED', 'MISSED', 'PENDING']),
        // CareMember.id de quien la registró, o "voz" (voiceBrain/Alexa). Ver src/lib/attribution.ts.
        recordedBy: a.string(),
        recordedAt: a.datetime(),
        note: a.string(),
        // Confirmación por voz (ver amplify/functions/shared/dose-confirm.ts).
        snoozeCount: a.integer(), // veces que pidió "todavía no" (máx. 2)
        snoozedUntil: a.datetime(), // no volver a preguntar antes de esta hora
        escalatedAt: a.datetime(), // cuándo se avisó a la familia por no confirmar (evita alertas duplicadas)
        ...membersCreate,
      })
      .secondaryIndexes((i) => [
        i('elderId').sortKeys(['scheduledAt']),
        i('status').sortKeys(['scheduledAt']).queryField('doseEventsByStatus'),
      ])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['create', 'read', 'update']),
      ]),

    CareLog: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        // WATER queda por compatibilidad con registros viejos; LIQUID lo reemplaza.
        type: a.enum(['MEAL', 'WATER', 'LIQUID', 'MOOD', 'SYMPTOM', 'NOTE', 'SLEEP', 'BOWEL', 'URINE', 'SIGN']),
        value: a.string(),
        note: a.string(),
        // Registro rápido estructurado (todos opcionales). Valores: ver amplify/functions/shared/quicklog.ts.
        rating: a.string(), // MUY_BIEN | BIEN | MAL | NO_COMIO
        mealMoment: a.string(), // DESAYUNO | COMIDA | CENA | COLACION
        liquidType: a.string(), // AGUA | CAFE | REFRESCO | GLUCERNA | OTRO
        amount: a.string(), // MEDIO_VASO | VASO | TAZA | LATA
        moodValue: a.string(), // CONTENTA | TRANQUILA | TRISTE | INQUIETA | DOLOR | OTRO
        painLocation: a.string(), // CABEZA | PECHO | ESTOMAGO | ESPALDA | PIERNAS | OTRO
        painIntensity: a.string(), // POCO | REGULAR | MUCHO
        // Sueño, baño y señales (análisis de hábitos, ver shared/insights.ts).
        sleepHours: a.float(), // horas de sueño de anoche (punto medio del rango elegido)
        sleepQuality: a.string(), // BIEN | INQUIETA | MAL
        bowelType: a.integer(), // escala de Bristol 1-7
        blood: a.string(), // NO | ROJA | NEGRA
        strain: a.boolean(), // evacuó con esfuerzo
        urine: a.string(), // NORMAL | OSCURA | ARDOR
        sign: a.string(), // CANSANCIO | PALIDEZ | MAREO | FALTA_AIRE | CONFUSION | FIEBRE
        text: a.string(),
        recordedBy: a.string(),
        recordedAt: a.datetime(),
        // createdAt lo genera Amplify automáticamente en todos los modelos.
        ...membersCreate,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['create', 'read']),
      ]),

    /**
     * Signos vitales: presión arterial (diaria), pulso y peso. Una fila por medición; los campos son opcionales
     * para poder anotar solo el peso o solo la presión. Clasificación y avisos: shared/vitals.ts.
     */
    VitalReading: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        measuredAt: a.datetime().required(),
        systolic: a.integer(), // mmHg, número de arriba
        diastolic: a.integer(), // mmHg, número de abajo
        pulse: a.integer(), // latidos por minuto
        weightKg: a.float(),
        position: a.string(), // ACOSTADA | SENTADA
        arm: a.string(), // IZQUIERDO | DERECHO
        note: a.string(),
        recordedBy: a.string(),
        recordedAt: a.datetime(),
        ...membersCreate,
      })
      .secondaryIndexes((i) => [i('elderId').sortKeys(['measuredAt'])])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['create', 'read']),
      ]),

    /**
     * Cuidados en cama y compañía: cambio de postura, piel y sábanas, movilización, actividades de compañía y aseo.
     * Un registro por cuidado hecho. Lógica y avisos: shared/bedcare.ts y shared/hygiene.ts (aseo).
     */
    BedCareEvent: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        kind: a.enum(['POSTURA', 'PIEL', 'MOVILIZACION', 'COMPANIA', 'ASEO']),
        doneAt: a.datetime().required(),
        position: a.string(), // DERECHO | BOCA_ARRIBA | IZQUIERDO | SEMISENTADA
        areas: a.string().array(), // zonas de piel revisadas o partes movilizadas
        creamApplied: a.boolean(),
        linensOk: a.boolean(),
        skinFinding: a.string(), // BIEN | ENROJECIDA | HERIDA
        activity: a.string(), // PLATICA | MUSICA | LECTURA | LLAMADA | VISITA | FOTOS | ORACION | VENTANA | OTRO
        minutes: a.integer(),
        findings: a.string().array(), // ASEO: PIEL_IRRITADA | ORINA_OLOR | PIES_HERIDA | BOCA_LLAGA | PIDE_CAMBIO
        note: a.string(),
        recordedBy: a.string(),
        recordedAt: a.datetime(),
        ...membersCreate,
      })
      .secondaryIndexes((i) => [i('elderId').sortKeys(['doneAt'])])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['create', 'read']),
      ]),

    Alert: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        severity: a.enum(['INFO', 'DECISION', 'URGENT']),
        reason: a.string().required(),
        resolved: a.boolean().default(false),
        resolvedBy: a.string(),
        /**
         * "Necesito ayuda" (ver shared/help.ts): qué necesita (ALGO práctico, se siente MAL o es URGENTE) y a quién se le
         * avisa: TURNO = a la cuidadora que está de turno (si no contesta en 5 min, a la familia); TODOS = a la familia y a
         * la cuidadora de turno. Sin `routeTo` (otras alertas): a quien tenga los SMS de alertas encendidos, como antes.
         */
        need: a.enum(['ALGO', 'MAL', 'URGENTE']),
        routeTo: a.enum(['TURNO', 'TODOS']),
        /** Quién contestó "Ya voy" desde el SMS y cuándo; `ackTold`: ya se le dijo a ella (Alexa). */
        ackByName: a.string(),
        ackAt: a.datetime(),
        ackTold: a.boolean(),
        /** Cuándo se le avisó a la familia porque la cuidadora no contestó. */
        escalatedAt: a.datetime(),
        ...membersCreate,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['create', 'read']),
      ]),

    DailySummary: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        date: a.date().required(),
        text: a.string().required(),
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId').sortKeys(['date'])])
      .authorization((allow) => [
        // Crear pasa por la mutación saveCoverage (valida en el servidor); la familia solo lee y borra.
        allow.ownersDefinedIn('familyMembers').to(['read', 'delete']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /**
     * Vinculación de un dispositivo Alexa con un Elder mediante código de 6 dígitos.
     * La familia crea el registro (status PENDING); alexa-handler lo completa (LINKED).
     */
    AlexaLink: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        code: a.string().required(),
        expiresAt: a.datetime().required(),
        status: a.enum(['PENDING', 'LINKED', 'REVOKED']),
        alexaUserId: a.string(),
        deviceId: a.string(),
        // Recordatorios de Alexa (Reminders API). La familia los activa en /familia.
        remindersEnabled: a.boolean(),
        // JSON { "09:00": { "token": "<alertToken>", "name": "<displayName usado en el texto>" } }
        reminderTokens: a.string(),
        ...members,
      })
      .secondaryIndexes((i) => [i('code'), i('deviceId'), i('elderId')])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /**
     * Tableta de la persona (shared/tablet.ts). La familia genera un código; en la tableta se escribe una vez en
     * /tableta y tablet-link crea su cuenta (grupo TABLET), la agrega al círculo como lectora y marca el enlace LINKED.
     * Solo la familia lo ve; "Desvincular" borra la cuenta y la quita del círculo.
     */
    TabletLink: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        code: a.string().required(), // "K7QM-2XPA"; al vincular se reemplaza para que no se pueda volver a usar
        expiresAt: a.datetime().required(),
        status: a.enum(['PENDING', 'LINKED', 'REVOKED']),
        name: a.string(),
        cognitoUsername: a.string(),
        cognitoSub: a.string(),
        linkedAt: a.datetime(),
        familyMembers: a.string().array(),
      })
      .secondaryIndexes((i) => [i('code'), i('elderId')])
      .authorization((allow) => [allow.ownersDefinedIn('familyMembers')]),

    // ---- Entretenimiento ------------------------------------------------

    /** Mensaje de voz grabado por la familia. El audio vive en S3 (family-voices/). */
    FamilyVoice: a
      .model({
        careCircleId: a.id().required().authorization(readOnly),
        elderId: a.id().required().authorization(readOnly),
        title: a.string().required().authorization(readOnly),
        recordedByName: a.string().required().authorization(readOnly),
        relationship: a.string().authorization(readOnly), // "nieta", "hijo"...
        durationSec: a.integer().authorization(readOnly),
        s3Key: a.string().required().authorization(readOnly),
        message: a.string().authorization(readOnly),
        /** "sub::username" de quien lo grabó: puede borrarlo (removeFamilyVoice), igual que el administrador. */
        uploaderIdentity: a.string().authorization(readOnly),
        playCount: a.integer().default(0),
        lastPlayedAt: a.datetime(),
        // createdAt lo genera Amplify.
        ...membersReadOnly,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        // Crear pasa por la mutación addFamilyVoice (valida en el servidor) y borrar por removeFamilyVoice: la familia solo lee.
        allow.ownersDefinedIn('familyMembers').to(['read']),
        // Lectura y actualización (playCount). TODO: limitar el update a playCount/lastPlayedAt con reglas por campo.
        allow.ownersDefinedIn('caregiverMembers').to(['read', 'update']),
      ]),

    /**
     * Foto de la familia para el salvapantallas del modo Zulemom. La imagen vive en S3 (family-photos/), ya reducida y
     * sin metadatos (ver src/lib/photo.ts). Cualquiera de la familia sube; la cuidadora solo ve. Nadie borra desde el
     * cliente: removeFamilyPhoto comprueba que sea quien la subió o el administrador, y borra también el archivo.
     */
    FamilyPhoto: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        s3Key: a.string().required(),
        caption: a.string(), // "Sofi, tu nieta, en su graduación"
        uploadedByName: a.string().required(),
        uploaderIdentity: a.string().required(), // "sub::username" de quien la subió
        width: a.integer(),
        height: a.integer(),
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        // Crear pasa por la mutación addFamilyPhoto (revisa el archivo y valida en el servidor); la familia solo lee.
        allow.ownersDefinedIn('familyMembers').to(['read']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /** Registro de lo que Zulemom escuchó (voces de la familia y libros). */
    ListeningSession: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        // AUDIBLE_SUGGESTION: reservado. Audible no expone API, así que hoy no se puede observar.
        sourceType: a.enum(['FAMILY_VOICE', 'BOOK', 'AUDIBLE_SUGGESTION']),
        itemId: a.string(),
        title: a.string(),
        startedAt: a.datetime().required(),
        durationSec: a.integer().required(),
        ...membersCreate,
      })
      .secondaryIndexes((i) => [i('elderId').sortKeys(['startedAt'])])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['create', 'read']),
      ]),

    /** Libro sugerido por la familia (Audible no tiene API: solo se sugiere y Alexa lo reproduce). */
    BookSuggestion: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        title: a.string().required(),
        author: a.string(),
        suggestedByName: a.string().required(),
        note: a.string(),
        source: a.enum(['AUDIBLE', 'FREE']),
        status: a.enum(['SUGGESTED', 'STARTED', 'LIKED', 'DISLIKED']),
        suggestedForTime: a.string(), // "HH:mm" opcional
        alexaPhrase: a.string(), // "Alexa, reproduce <título> de Audible" o "Alexa, lee <título>"
        /** Descripción corta, escrita por la familia (no se copia el texto de la editorial). */
        description: a.string(),
        /** Audible: la familia confirmó que el libro ya está en su biblioteca (comprado o incluido en su plan). Zulemom no puede comprobarlo. */
        ownedConfirmed: a.boolean(),
        /** El libro de Audible que la tableta le pide al Echo con "Mi audiolibro". Solo uno por persona (setCurrentBook). */
        isCurrent: a.boolean(),
        /** Prueba guiada: la familia dijo la frase frente al Echo y confirmó que sonó. Lo declara una persona; Zulemom no puede comprobarlo. */
        testedAt: a.string(),
        testedByName: a.string(),
        /** Enlace https a la ficha del libro en Audible o Amazon; solo para que la familia lo abra. */
        url: a.string(),
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        // Crear pasa por la mutación saveBookSuggestion (valida en el servidor); la familia solo lee y borra.
        allow.ownersDefinedIn('familyMembers').to(['read', 'delete']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /** Progreso de un audiolibro libre (LibriVox): capítulo y posición para retomar. */
    BookProgress: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        source: a.string().required(), // "LIBRIVOX"
        externalId: a.string(),
        title: a.string().required(),
        author: a.string(),
        chapterTitles: a.string().array(),
        chapterUrls: a.string().array(), // HTTPS, MP3
        chapterIndex: a.integer().default(0),
        offsetMs: a.integer().default(0),
        completed: a.boolean().default(false),
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /**
     * Rutina de Alexa que la familia creó en la app de Alexa (prende el Fire TV y abre un programa).
     * Nuestra skill NO controla el Fire TV: solo guarda la frase y la sugiere. Ver docs/TV.md.
     */
    TvRoutine: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        phrase: a.string().required(), // "Alexa, quiero ver las noticias"
        description: a.string(), // "Prende la tele y pone el noticiero en YouTube"
        category: a.enum(['NEWS', 'NOVELA', 'MUSIC', 'MOVIE', 'OTHER']),
        scheduledTime: a.string(), // "HH:mm" en America/Mexico_City (opcional)
        daysOfWeek: a.integer().array(), // 0 = domingo ... 6 = sábado; vacío = todos los días
        active: a.boolean().default(true),
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        // Crear y cambiar pasa por la mutación saveTvRoutine (valida en el servidor); la familia solo lee y borra.
        allow.ownersDefinedIn('familyMembers').to(['read', 'delete']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    // ---- Telefonía ------------------------------------------------------

    /**
     * Agencia o cuidadora suplente de confianza, para pedir un reemplazo (shared/coverage.ts). Las elige la familia; la
     * app no recomienda agencias ni les escribe por su cuenta.
     */
    BackupContact: a
      .model({
        careCircleId: a.id().required(),
        name: a.string().required(),
        kind: a.enum(['AGENCIA', 'PERSONA']),
        phoneE164: a.string(),
        email: a.string(),
        website: a.url(), // sitio web de la agencia (https://…)
        notes: a.string(),
        active: a.boolean().default(true),
        ...members,
      })
      .secondaryIndexes((i) => [i('careCircleId')])
      .authorization((allow) => [
        // Crear y cambiar pasa por la mutación saveBackupContact (valida en el servidor); la familia solo lee y borra.
        allow.ownersDefinedIn('familyMembers').to(['read', 'delete']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /** Quién cuida un día: alguien DESCANSA (o falta) o alguien la CUBRE. Un día con descanso y sin cobertura queda sin cuidadora. */
    CareCoverage: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        date: a.date().required(), // YYYY-MM-DD (America/Mexico_City)
        kind: a.enum(['DESCANSO', 'CUBRE', 'PENDIENTE']), // PENDIENTE: ya se sabe que falta alguien y se está buscando
        who: a.string().required(), // nombre que se muestra: "Rosa", "Gaby", "Agencia Cuidarte"
        memberId: a.id(), // CareMember, si es del equipo
        backupId: a.id(), // BackupContact, si es una agencia o suplente
        note: a.string(),
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId').sortKeys(['date'])])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /**
     * Noticias para Zulemom: "Hoy es el cumpleaños de tu hijo Alejandro", "Hoy es el examen profesional de Fernanda".
     * La familia y la cuidadora las escriben; solo la familia las borra. La tableta y Alexa se las dicen una vez al día, en
     * su primera interacción desde las 11:30 (CDMX), y se las repiten si pregunta. `text` se dice tal cual. Un
     * CUMPLEANOS se repite cada año en el mes y día de `startDate`; una NOTICIA vale de `startDate` a `endDate`.
     * `toldOn` (YYYY-MM-DD) lo escribe voice-brain al decirla, para no repetirla ese día sin que ella pregunte.
     */
    FamilyNews: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        kind: a.enum(['CUMPLEANOS', 'NOTICIA']),
        text: a.string().required(),
        startDate: a.date().required(), // YYYY-MM-DD (America/Mexico_City)
        endDate: a.date(), // NOTICIA: último día; si falta, solo startDate
        createdByName: a.string(),
        toldOn: a.date(),
        ...membersCreate,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        // Crear pasa por la mutación saveNews (valida en el servidor); la familia solo lee y borra.
        allow.ownersDefinedIn('familyMembers').to(['read', 'delete']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /** Contacto que puede llamar a Zulemom. phoneE164 en formato "+525512345678". */
    PhoneContact: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        name: a.string().required(),
        relationship: a.string(),
        phoneE164: a.string().required(),
        allowlisted: a.boolean().default(true),
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId')])
      .authorization((allow) => [
        // Crear y cambiar pasa por la mutación savePhoneContact (valida en el servidor); la familia solo lee y borra.
        allow.ownersDefinedIn('familyMembers').to(['read', 'delete']),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    /** Historial de llamadas (la hora se muestra en America/Mexico_City). */
    CallLog: a
      .model({
        careCircleId: a.id().required(),
        elderId: a.id().required(),
        direction: a.enum(['IN', 'OUT']),
        fromNumber: a.string(),
        contactId: a.id(),
        status: a.enum(['ANSWERED', 'DECLINED', 'MISSED']),
        startedAt: a.datetime().required(),
        durationSec: a.integer(),
        ...members,
      })
      .secondaryIndexes((i) => [i('elderId').sortKeys(['startedAt'])])
      .authorization((allow) => [
        allow.ownersDefinedIn('familyMembers'),
        allow.ownersDefinedIn('caregiverMembers').to(['read']),
      ]),

    // ---- Operaciones personalizadas -------------------------------------

    /** Lee una receta (clave S3) con Bedrock Nova y devuelve los medicamentos sugeridos. */
    parsePrescription: a
      .mutation()
      .arguments({ key: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(parsePrescription))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Contacto de emergencia del Elder (nombre, parentesco y teléfono). */
    EmergencyContact: a.customType({
      name: a.string().required(),
      relationship: a.string(),
      phone: a.string().required(),
    }),

    /**
     * Da acceso real a un miembro del equipo: usuario de Cognito, grupo de su rol, su identidad en las listas de miembros
     * del círculo y de todos sus registros, y correo de invitación. Solo la familia del círculo (se comprueba en la
     * Lambda). Ver docs/ARCHITECTURE.md ("Equipo de cuidado y Cognito").
     */
    inviteCareMember: a
      .mutation()
      .arguments({ memberId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(inviteMember))
      .authorization((allow) => [allow.group('FAMILY')]),

    /**
     * Desactiva a un miembro del equipo y le quita el acceso a todos los registros del círculo. Solo el administrador
     * (se comprueba en la Lambda). Para volver a darle acceso: reactivar y volver a invitar.
     */
    deactivateCareMember: a
      .mutation()
      .arguments({ memberId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(inviteMember))
      .authorization((allow) => [allow.group('FAMILY')]),

    /**
     * Borra para siempre a un miembro del equipo que ya está desactivado (su ficha y sus preferencias de aviso; lo que
     * anotó queda en el historial). Solo el administrador (se comprueba en la Lambda).
     */
    removeCareMember: a
      .mutation()
      .arguments({ memberId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(inviteMember))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Quita a una persona del círculo con todo su historial y sus archivos. Solo el administrador (se comprueba en la Lambda). */
    /** Da de baja a una persona (la borra con todo lo suyo). `reason`: DECEASED, NO_LONGER_NEEDS_CARE u OTHER; `confirm`: "Si entiendo". Solo el administrador. */
    removeElder: a
      .mutation()
      .arguments({ elderId: a.id().required(), reason: a.string().required(), note: a.string(), confirm: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(removeElder))
      .authorization((allow) => [allow.group('FAMILY')]),

    /**
     * Guarda las preferencias de aviso de un miembro. Solo el administrador del círculo o el propio
     * miembro (su sub = CareMember.cognitoSub) pueden llamarla; se comprueba en la Lambda.
     */
    saveNotificationPrefs: a
      .mutation()
      .arguments({
        memberId: a.id().required(),
        dailyEmail: a.boolean().required(),
        smsAlerts: a.boolean().required(),
        quietStart: a.string(),
        quietEnd: a.string(),
        /** Idioma del correo diario: 'es' o 'en'. Si no viene, se conserva el que tenía. */
        language: a.string(),
      })
      .returns(a.json())
      .handler(a.handler.function(notificationPrefs))
      .authorization((allow) => [allow.group('FAMILY'), allow.group('CAREGIVER')]),

    /**
     * Crea o cambia los datos de una persona (`elderId` vacío = registrar). Solo el administrador del círculo; cualquier
     * miembro de la familia puede cambiar únicamente `pillbox`. `fields` es un objeto JSON con la lista cerrada de campos
     * de circle-write/logic.ts.
     */
    saveElder: a
      .mutation()
      .arguments({ careCircleId: a.id(), elderId: a.id(), fields: a.json().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY')]),

    /**
     * Agrega (`medicationId` vacío) o cambia una medicina (nombre, dosis, horario, pastillero, baja). Cualquier miembro de
     * la familia; queda anotado en el historial.
     */
    saveMedication: a
      .mutation()
      .arguments({ elderId: a.id().required(), medicationId: a.id(), fields: a.json().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Anota un descanso, una cobertura o un "por definir" de la cuidadora en un día. Solo la familia; valida en el servidor. */
    saveCoverage: a
      .mutation()
      .arguments({ elderId: a.id().required(), fields: a.json().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Agrega un libro al librero de la persona. Solo la familia; valida en el servidor. */
    saveBookSuggestion: a
      .mutation()
      .arguments({ elderId: a.id().required(), fields: a.json().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY')]),

    /**
     * Prueba guiada de un libro de Audible: `worked` = la familia dijo la frase frente al Echo y el libro sonó (guarda cuándo
     * y quién); `worked` = false borra la marca. Solo la familia de la persona; se comprueba en la Lambda.
     */
    setCurrentBook: a
      .mutation()
      .arguments({ elderId: a.id().required(), bookId: a.id().required(), current: a.boolean().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY')]),

    markBookTested: a
      .mutation()
      .arguments({ bookId: a.id().required(), worked: a.boolean().required(), by: a.string() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Agrega (`routineId` vacío) o cambia una rutina de tele de la persona. Solo la familia; valida en el servidor. */
    saveTvRoutine: a
      .mutation()
      .arguments({ elderId: a.id().required(), routineId: a.id(), fields: a.json().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Agrega (`backupId` vacío) o cambia una agencia o suplente de respaldo del círculo. Solo la familia; valida en el servidor. */
    saveBackupContact: a
      .mutation()
      .arguments({ careCircleId: a.id().required(), backupId: a.id(), fields: a.json().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Agrega (`contactId` vacío) o cambia un contacto del teléfono de la persona. Solo la familia; valida en el servidor. */
    savePhoneContact: a
      .mutation()
      .arguments({ elderId: a.id().required(), contactId: a.id(), fields: a.json().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Agrega una noticia o cumpleaños para la persona. Familia o cuidadora; valida en el servidor. */
    saveNews: a
      .mutation()
      .arguments({ elderId: a.id().required(), fields: a.json().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY'), allow.group('CAREGIVER')]),

    /** Agrega (`memberId` vacío) o cambia a un miembro del equipo. Solo el administrador del círculo. */
    saveMember: a
      .mutation()
      .arguments({ careCircleId: a.id(), memberId: a.id(), fields: a.json().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY')]),

    /**
     * Elimina el círculo completo con todos sus datos, archivos y cuentas de acceso. No se puede deshacer. Solo el
     * administrador, y solo con la frase "Si entiendo" (se comprueba en el servidor). Devuelve `done: false` si no
     * alcanzó en el tiempo de AppSync: se vuelve a llamar hasta `done: true`.
     */
    deleteCircle: a
      .mutation()
      .arguments({ careCircleId: a.id().required(), confirm: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(deleteCircle))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Cede el papel de administrador a otro miembro de la familia que ya tiene acceso. Solo el administrador actual. */
    transferAdmin: a
      .mutation()
      .arguments({ careCircleId: a.id().required(), memberId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY')]),

    /**
     * Quien entra a la app marca como verificadas sus propias filas del equipo (CareMember.cognitoSub = su sub): así la
     * familia ve que la invitación llegó y se usó. Solo escribe `verifiedAt`, y solo en las filas de quien llama.
     */
    markVerified: a
      .mutation()
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY'), allow.group('CAREGIVER')]),

    /** Cada quien cambia su propio nombre (en todos los círculos donde está). */
    renameMe: a
      .mutation()
      .arguments({ name: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(circleWrite))
      .authorization((allow) => [allow.group('FAMILY'), allow.group('CAREGIVER')]),

    CallerInfo: a.customType({
      e164: a.string(),
      known: a.boolean().required(),
      contactId: a.id(),
      name: a.string(),
      relationship: a.string(),
      allowlisted: a.boolean(),
      /** RING_TABLET | RING_TABLET_UNKNOWN | DIVERT */
      policy: a.string().required(),
    }),

    /**
     * Quién llama. La usan la tableta (Cognito FAMILY/CAREGIVER, con comprobación de pertenencia)
     * y Asterisk (autorizador Lambda con token en SSM; ver docs/TELEPHONY.md).
     */
    resolveCaller: a
      .query()
      .arguments({ elderId: a.id().required(), phone: a.string() })
      .returns(a.ref('CallerInfo'))
      .handler(a.handler.function(phoneBridge))
      .authorization((allow) => [allow.custom(), allow.group('FAMILY'), allow.group('CAREGIVER')]),

    /** Registra una llamada y avisa a la familia si el número es desconocido. */
    logCall: a
      .mutation()
      .arguments({
        elderId: a.id().required(),
        direction: a.string(),
        fromNumber: a.string(),
        status: a.string().required(), // ANSWERED | DECLINED | MISSED
        startedAt: a.datetime(),
        durationSec: a.integer(),
      })
      .returns(a.json())
      .handler(a.handler.function(phoneBridge))
      .authorization((allow) => [allow.custom(), allow.group('FAMILY'), allow.group('CAREGIVER')]),

    /** Cerebro de voz compartido (Modo Zulemom). Alexa lo invoca directamente. */
    voiceBrain: a
      .mutation()
      .arguments({
        elderId: a.id().required(),
        utterance: a.string().required(),
        channel: a.string().required(), // "web" | "alexa"
        locale: a.string().required(), // "es-MX"
        context: a.string(), // "incoming_call" | "in_call" (opcional)
        doseIds: a.id().array(), // respuesta a "¿ya se tomó su pastilla?": las dosis por las que se preguntó
        unclearCount: a.integer(), // veces seguidas que no se entendió la respuesta
        helpPending: a.boolean(), // respuesta a "¿qué necesitas?" (después de "necesito ayuda")
        intentHint: a.string(), // desde la web solo "NEWS_TODAY" (noticias en su primera interacción); otras se ignoran
      })
      .returns(a.ref('VoiceBrainResult'))
      .handler(a.handler.function(voiceBrain))
      .authorization((allow) => [allow.group('CAREGIVER'), allow.group('FAMILY'), allow.group('TABLET')]),

    VoiceAction: a.customType({
      type: a.string().required(),
      id: a.string(),
      detail: a.string(),
      url: a.string(),
      title: a.string(),
      token: a.string(),
      offsetMs: a.integer(),
    }),

    VoiceBrainResult: a.customType({
      replyText: a.string().required(),
      intent: a.string().required(),
      actions: a.ref('VoiceAction').array().required(),
    }),

    /** URL prefirmada (1 h) para escuchar una voz de la familia. Solo miembros del círculo. */
    voiceUrl: a
      .query()
      .arguments({ voiceId: a.id().required() })
      .returns(a.string())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY'), allow.group('TABLET'), allow.group('CAREGIVER')]),

    /** Fotos de la familia de una persona, con URL prefirmada (1 h). Solo miembros del círculo. */
    /** { [medicationId]: url } de las fotos de las medicinas de una persona. Miembros del círculo. */
    medicationPhotos: a
      .query()
      .arguments({ elderId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY'), allow.group('CAREGIVER')]),

    /** Desvincula una tableta: borra su cuenta y la quita del círculo. Solo el administrador del círculo. */
    unlinkTablet: a
      .mutation()
      .arguments({ linkId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(tabletLink))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Pone (o cambia) la foto de una medicina ya subida a medication-photos/. Solo la familia; borra la anterior. */
    setMedicationPhoto: a
      .mutation()
      .arguments({ medicationId: a.id().required(), s3Key: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** El memorial con sus fotos firmadas (1 h). Miembros de la familia del círculo. */
    memorialView: a
      .query()
      .arguments({ memorialId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Crea el memorial de una persona antes de darla de baja: copia las fotos elegidas. Solo el administrador. */
    buildMemorial: a
      .mutation()
      .arguments({ elderId: a.id().required(), deathDate: a.string(), message: a.string(), photoIds: a.string().array() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Enciende o apaga el enlace público del memorial. Solo el administrador. */
    setMemorialShared: a
      .mutation()
      .arguments({ memorialId: a.id().required(), shared: a.boolean().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /**
     * Corrige un memorial: nombre, años, fecha, mensaje, y cuáles fotos se quedan y cuál es la principal. Solo el administrador.
     * El enlace público no cambia. Los mensajes y las velas no se tocan.
     */
    editMemorial: a
      .mutation()
      .arguments({
        memorialId: a.id().required(),
        name: a.string().required(),
        fullName: a.string(),
        birthYear: a.integer(),
        deathDate: a.string(),
        message: a.string(),
        keepKeys: a.string().array(),
        profileKey: a.string(),
      })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Borra el memorial y sus fotos. Solo el administrador. */
    removeMemorial: a
      .mutation()
      .arguments({ memorialId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Deja un mensaje en el memorial. Cualquier miembro del círculo. */
    addMemorialTribute: a
      .mutation()
      .arguments({ memorialId: a.id().required(), text: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY'), allow.group('CAREGIVER')]),

    /** Quita un mensaje del memorial. El administrador o quien lo escribió. */
    removeMemorialTribute: a
      .mutation()
      .arguments({ memorialId: a.id().required(), tributeId: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY'), allow.group('CAREGIVER')]),

    /** Destaca un mensaje del memorial (va hasta arriba) o le quita el destacado. Uno a la vez. Solo el administrador. */
    pinMemorialTribute: a
      .mutation()
      .arguments({ memorialId: a.id().required(), tributeId: a.string().required(), pinned: a.boolean().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** La foto de la persona (URL firmada de 1 h) o null. Miembros del círculo (familia y cuidadora). */
    elderPhoto: a
      .query()
      .arguments({ elderId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY'), allow.group('CAREGIVER')]),

    /** Pone (o cambia) la foto de la persona ya subida a elder-photos/. Solo el administrador del círculo; borra la anterior. */
    setElderPhoto: a
      .mutation()
      .arguments({ elderId: a.id().required(), s3Key: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Quita la foto de la persona (y borra el archivo). Solo el administrador del círculo. */
    removeElderPhoto: a
      .mutation()
      .arguments({ elderId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Quita la foto de una medicina (y borra el archivo). Solo la familia. */
    removeMedicationPhoto: a
      .mutation()
      .arguments({ medicationId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    familyPhotos: a
      .query()
      .arguments({ elderId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY'), allow.group('TABLET'), allow.group('CAREGIVER')]),

    /** Borra una foto (registro y archivo). Solo quien la subió o el administrador del círculo. */
    /** Registra una foto ya subida a family-photos/: revisa el archivo (JPEG, tamaño), el pie y el límite por persona. Solo la familia. */
    addFamilyPhoto: a
      .mutation()
      .arguments({ elderId: a.id().required(), s3Key: a.string().required(), caption: a.string(), uploadedByName: a.string(), width: a.integer(), height: a.integer() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Registra un mensaje de voz ya subido a family-voices/: revisa el archivo (MP3, tamaño) y los datos. Solo la familia. */
    addFamilyVoice: a
      .mutation()
      .arguments({ elderId: a.id().required(), fields: a.json().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Borra un mensaje de voz y su archivo. Quien lo grabó o el administrador del círculo (media-url lo comprueba). */
    removeFamilyVoice: a
      .mutation()
      .arguments({ voiceId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    removeFamilyPhoto: a
      .mutation()
      .arguments({ photoId: a.id().required() })
      .returns(a.json())
      .handler(a.handler.function(mediaUrl))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Busca audiolibros en español de dominio público en LibriVox. */
    searchFreeBooks: a
      .query()
      .arguments({ query: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(freeBooks))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Agrega un audiolibro de LibriVox a la lista de Zulemom (crea BookProgress). */
    addFreeBook: a
      .mutation()
      .arguments({ elderId: a.id().required(), librivoxId: a.string().required() })
      .returns(a.json())
      .handler(a.handler.function(freeBooks))
      .authorization((allow) => [allow.group('FAMILY')]),

    /** Texto a voz con Amazon Polly. Devuelve MP3 en base64. */
    speak: a
      .query()
      .arguments({ text: a.string().required(), alexaCommand: a.boolean() })
      .returns(a.string())
      .handler(a.handler.function(speak))
      .authorization((allow) => [allow.group('CAREGIVER'), allow.group('FAMILY'), allow.group('TABLET')]),

    /**
     * Resumen diario con IA (AI Kit). a.generation() solo admite modelos Claude.
     * TODO: el cliente (o una función programada) arma `events` con DoseEvent y
     * CareLog del día y guarda el texto en DailySummary.
     */
    dailySummary: a
      .generation({
        // a.generation solo acepta Claude. Claude 3.5 Haiku ya no está vigente en Bedrock; Haiku 4.5 usa un perfil global y
        // pide aceptar una vez el acuerdo de Anthropic en la consola de Bedrock (ver README, pasos manuales).
        aiModel: a.ai.model('Claude Haiku 4.5'),
        // Mismo prompt que usa daily-report al llamar a Bedrock directamente (una Lambda no puede invocar
        // una a.generation: las operaciones personalizadas no admiten allow.resource).
        systemPrompt: DAILY_SUMMARY_PROMPT,
        inferenceConfiguration: { maxTokens: DAILY_SUMMARY_MAX_TOKENS, temperature: 0.3 },
      })
      .arguments({
        elderName: a.string().required(),
        date: a.string().required(),
        events: a.string().required(), // JSON con tomas y registros del día
      })
      .returns(a.customType({ summary: a.string().required() }))
      .authorization((allow) => [allow.group('FAMILY'), allow.group('CAREGIVER')]),
  })
  .authorization((allow) => [
    allow.resource(checkDoses),
    allow.resource(voiceBrain),
    allow.resource(alexaHandler),
    allow.resource(mediaUrl),
    allow.resource(freeBooks),
    allow.resource(phoneBridge),
    allow.resource(dailyReport),
    allow.resource(notificationPrefs),
    allow.resource(alertNotifier),
    allow.resource(helpAck),
    allow.resource(memorialPublic),
    allow.resource(tabletLink),
    allow.resource(inviteMember),
    allow.resource(removeElder),
    allow.resource(circleWrite),
    allow.resource(deleteCircle),
  ]); // acceso por IAM a toda la API; voiceBrain verifica pertenencia a mano

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
    // Asterisk (puente telefónico) se autentica con un token, no con Cognito.
    lambdaAuthorizationMode: { function: phoneAuthorizer, timeToLiveInSeconds: 300 },
  },
});
