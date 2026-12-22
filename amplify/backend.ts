import { defineBackend } from '@aws-amplify/backend';
import { Duration, Tags } from 'aws-cdk-lib';
import { Policy, PolicyStatement, Role, ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import { StartingPosition, FilterCriteria, FilterRule, FunctionUrlAuthType, HttpMethod } from 'aws-cdk-lib/aws-lambda';
import { DynamoEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import { CfnSchedule } from 'aws-cdk-lib/aws-scheduler';
import { auth } from './auth/resource';
import { appUrl } from './app-url';
import { data } from './data/resource';
import { storage } from './storage/resource';
import { checkDoses } from './functions/check-doses/resource';
import { parsePrescription } from './functions/parse-prescription/resource';
import { voiceBrain } from './functions/voice-brain/resource';
import { speak } from './functions/speak/resource';
import { alexaHandler } from './functions/alexa-handler/resource';
import { mediaUrl } from './functions/media-url/resource';
import { freeBooks } from './functions/free-books/resource';
import { phoneBridge } from './functions/phone-bridge/resource';
import { phoneAuthorizer } from './functions/phone-authorizer/resource';
import { inviteMember } from './functions/invite-member/resource';
import { removeElder } from './functions/remove-elder/resource';
import { dailyReport } from './functions/daily-report/resource';
import { notificationPrefs } from './functions/notification-prefs/resource';
import { alertNotifier } from './functions/alert-notifier/resource';
import { helpAck } from './functions/help-ack/resource';
import { memorialPublic } from './functions/memorial-public/resource';
import { tabletLink } from './functions/tablet-link/resource';
import { deleteCircle } from './functions/delete-circle/resource';

const backend = defineBackend({
  auth,
  data,
  storage,
  checkDoses,
  parsePrescription,
  voiceBrain,
  speak,
  alexaHandler,
  mediaUrl,
  freeBooks,
  phoneBridge,
  phoneAuthorizer,
  inviteMember,
  removeElder,
  dailyReport,
  notificationPrefs,
  alertNotifier,
  helpAck,
  memorialPublic,
  tabletLink,
  deleteCircle,
});

// Etiqueta en TODOS los recursos (todas las pilas): permite encontrarlos, ver su costo y comprobar que no quede nada al borrar.
// AWS Resource Groups / Tag Editor y Cost Explorer filtran por project=zulemom-care.
Tags.of(backend.stack.node.root).add('project', 'zulemom-care');

// Revisión con el skill de Amplify (docs/AGENT_TOOLKIT_PROOF.md):
// - gen2-auth-backend: el identity pool da identidades de invitado por defecto. La app no las usa (no hay reglas
//   allow.guest() en Data ni en Storage), así que se apagan.
backend.auth.resources.cfnResources.cfnIdentityPool.allowUnauthenticatedIdentities = false;
// - gen2-cdk-geo-pubsub: respaldo continuo (PITR, 35 días) en todas las tablas. Son datos de salud de una persona;
//   con unos MB de datos cuesta centavos al mes.
for (const table of Object.values(backend.data.resources.cfnResources.amplifyDynamoDbTables)) {
  table.pointInTimeRecoveryEnabled = true;
}

// ---- Correos de Cognito desde SES (amplify/auth/emails.ts) -------------------------------------------------
// Con SES_SENDER_EMAIL, Cognito manda sus correos (código para cambiar la contraseña, invitación por la terminal) desde
// esa dirección, con la identidad de SES del DOMINIO (verificado en esta cuenta y región). Sin el límite de 50 al día
// del remitente de Cognito. Costo: el de SES por correo. Si no está definida, Cognito usa su remitente por defecto.
// TEMPORAL: aroundk8s.com es de otro proyecto; se usa durante el hackathon (ver docs/PENDIENTES.md, "Dominio propio").
const sender = process.env.SES_SENDER_EMAIL;
if (sender && /^[^\s@]+@[^\s@]+$/.test(sender)) {
  const pool = backend.auth.resources.cfnResources.cfnUserPool;
  pool.emailConfiguration = {
    emailSendingAccount: 'DEVELOPER',
    from: `Zulemom Care <${sender}>`,
    sourceArn: `arn:aws:ses:${pool.stack.region}:${pool.stack.account}:identity/${sender.split('@')[1]}`,
  };
}

// parsePrescription: leer recetas de S3 e invocar Nova en Bedrock (mínimo privilegio).
const parseFn = backend.parsePrescription.resources.lambda;
backend.storage.resources.bucket.grantRead(parseFn, 'prescriptions/*');
backend.parsePrescription.addEnvironment('STORAGE_BUCKET_NAME', backend.storage.resources.bucket.bucketName);
parseFn.addToRolePolicy(
  new PolicyStatement({
    actions: ['bedrock:InvokeModel'],
    resources: [
      'arn:aws:bedrock:*::foundation-model/amazon.nova-lite-v1:0',
      'arn:aws:bedrock:*:*:inference-profile/us.amazon.nova-lite-v1:0',
    ],
  }),
);

// voiceBrain: Bedrock Nova para clasificar intención (TODO en el handler; permiso ya listo).
backend.voiceBrain.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['bedrock:InvokeModel'],
    resources: [
      'arn:aws:bedrock:*::foundation-model/amazon.nova-lite-v1:0',
      'arn:aws:bedrock:*:*:inference-profile/us.amazon.nova-lite-v1:0',
    ],
  }),
);

// speak: caché de frases en S3 (solo la carpeta speech-cache/) y Amazon Polly (SynthesizeSpeech no admite restricción por recurso).
backend.storage.resources.bucket.grantReadWrite(backend.speak.resources.lambda, 'speech-cache/*');
backend.speak.addEnvironment('STORAGE_BUCKET_NAME', backend.storage.resources.bucket.bucketName);
backend.speak.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ['polly:SynthesizeSpeech'], resources: ['*'] }),
);

// alexaHandler: puede invocar voiceBrain y recibe el skill ID.
// ALEXA_SKILL_ID es una variable de entorno de build (consola de Amplify Hosting o shell del sandbox).
// El skill ID no es un secreto, pero se usa como eventSourceToken para que SOLO tu skill invoque la Lambda.
const alexaFn = backend.alexaHandler.resources.lambda;
backend.voiceBrain.resources.lambda.grantInvoke(alexaFn);
backend.alexaHandler.addEnvironment('VOICE_BRAIN_FUNCTION_NAME', backend.voiceBrain.resources.lambda.functionName);

const alexaSkillId = process.env.ALEXA_SKILL_ID;
if (alexaSkillId) {
  backend.alexaHandler.addEnvironment('ALEXA_SKILL_ID', alexaSkillId);
  alexaFn.addPermission('AlexaSkillInvoke', {
    principal: new ServicePrincipal('alexa-appkit.amazon.com'),
    action: 'lambda:InvokeFunction',
    eventSourceToken: alexaSkillId,
  });
} else {
  console.warn('ALEXA_SKILL_ID no definido: la skill de Alexa no podrá invocar alexa-handler.');
}

// Voces de la familia: voice-brain y media-url generan URLs prefirmadas (lectura de family-voices/*).
for (const fn of [backend.voiceBrain, backend.mediaUrl]) {
  backend.storage.resources.bucket.grantRead(fn.resources.lambda, 'family-voices/*');
  fn.addEnvironment('STORAGE_BUCKET_NAME', backend.storage.resources.bucket.bucketName);
}
// Quitar a una persona: remove-elder borra sus fotos, voces, fotos de medicinas y recetas de S3 (solo esos prefijos).
backend.storage.resources.bucket.grantDelete(backend.removeElder.resources.lambda, 'family-photos/*');
backend.storage.resources.bucket.grantDelete(backend.removeElder.resources.lambda, 'family-voices/*');
backend.storage.resources.bucket.grantDelete(backend.removeElder.resources.lambda, 'prescriptions/*');
backend.removeElder.addEnvironment('STORAGE_BUCKET_NAME', backend.storage.resources.bucket.bucketName);

// Eliminar la cuenta (deleteCircle): borra los mismos archivos que removeElder, y solo en el user pool de la app puede
// buscar y borrar usuarios (las cuentas de las tabletas y de quienes no están en otro círculo).
for (const prefix of ['family-photos/*', 'family-voices/*', 'medication-photos/*', 'elder-photos/*', 'prescriptions/*']) {
  backend.storage.resources.bucket.grantDelete(backend.deleteCircle.resources.lambda, prefix);
}
backend.deleteCircle.addEnvironment('STORAGE_BUCKET_NAME', backend.storage.resources.bucket.bucketName);
backend.deleteCircle.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);
backend.deleteCircle.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ['cognito-idp:ListUsers', 'cognito-idp:AdminDeleteUser'], resources: [backend.auth.resources.userPool.userPoolArn] }),
);

// Las fotos de recetas solo sirven para leer la receta (parsePrescription): se borran solas a los 30 días. Así no se
// quedan datos de salud guardados para siempre si nadie quita a la persona.
backend.storage.resources.cfnResources.cfnBucket.lifecycleConfiguration = {
  rules: [
    { id: 'recetas-30-dias', status: 'Enabled', prefix: 'prescriptions/', expirationInDays: 30 },
    // La caché de voz (speak) guarda frases ya habladas: pueden nombrar a la persona o a una medicina, así que vencen solas.
    { id: 'cache-de-voz-30-dias', status: 'Enabled', prefix: 'speech-cache/', expirationInDays: 30 },
  ],
};

// Fotos de la familia: media-url las firma (familyPhotos) y las borra (deleteFamilyPhoto). Solo ese prefijo.
backend.storage.resources.bucket.grantRead(backend.mediaUrl.resources.lambda, 'family-photos/*');
backend.storage.resources.bucket.grantDelete(backend.mediaUrl.resources.lambda, 'family-photos/*');
// Fotos de las medicinas: media-url las firma y las borra al cambiarlas o quitarlas. Solo ese prefijo.
backend.storage.resources.bucket.grantRead(backend.mediaUrl.resources.lambda, 'medication-photos/*');
backend.storage.resources.bucket.grantDelete(backend.mediaUrl.resources.lambda, 'medication-photos/*');
backend.storage.resources.bucket.grantDelete(backend.removeElder.resources.lambda, 'medication-photos/*');
// Foto de la persona: media-url la firma y la borra al cambiarla o quitarla; removeElder, al quitar a la persona.
backend.storage.resources.bucket.grantRead(backend.mediaUrl.resources.lambda, 'elder-photos/*');
backend.storage.resources.bucket.grantDelete(backend.mediaUrl.resources.lambda, 'elder-photos/*');
backend.storage.resources.bucket.grantDelete(backend.removeElder.resources.lambda, 'elder-photos/*');
// Memorial: media-url copia ahí las fotos elegidas, las firma y las borra. Eliminar la cuenta también las borra.
backend.storage.resources.bucket.grantReadWrite(backend.mediaUrl.resources.lambda, 'memorials/*');
backend.storage.resources.bucket.grantDelete(backend.mediaUrl.resources.lambda, 'memorials/*');
backend.storage.resources.bucket.grantDelete(backend.deleteCircle.resources.lambda, 'memorials/*');
// Voces: media-url las borra (removeFamilyVoice). Solo ese prefijo.
backend.storage.resources.bucket.grantDelete(backend.mediaUrl.resources.lambda, 'family-voices/*');

// Archivos propios para quien está en un grupo. Cognito le da a un usuario de FAMILY o CAREGIVER el rol de su grupo,
// no el rol "authenticated", y las reglas allow.entity('identity') de storage/resource.ts solo van en ese último
// (https://docs.amplify.aws/react/build-a-backend/storage/authorization/). Aquí se repiten en los roles de grupo, con
// la misma carpeta por identidad: cada quien solo lee, escribe y borra en {prefijo}/{su identity id}/.
// La política vive en la pila de storage (que ya depende de auth). Si se agregara al rol dentro de la pila de auth,
// auth dependería del bucket y CloudFormation marca una dependencia circular entre pilas anidadas.
{
  const bucket = backend.storage.resources.bucket;
  const ownPrefixes = ['prescriptions', 'family-voices', 'family-photos', 'medication-photos', 'elder-photos'];
  const me = '${cognito-identity.amazonaws.com:sub}';
  const policy = new Policy(backend.storage.stack, 'GroupOwnFilesPolicy', {
    statements: [
      new PolicyStatement({
        actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'],
        resources: ownPrefixes.map((p) => `${bucket.bucketArn}/${p}/${me}/*`),
      }),
      new PolicyStatement({
        actions: ['s3:ListBucket'],
        resources: [bucket.bucketArn],
        conditions: { StringLike: { 's3:prefix': ownPrefixes.flatMap((p) => [`${p}/${me}/*`, `${p}/${me}/`]) } },
      }),
    ],
  });
  for (const group of ['FAMILY', 'CAREGIVER'] as const) policy.attachToRole(backend.auth.resources.groups[group].role);
}

// phoneAuthorizer: lee el token del puente telefónico de SSM (SecureString).
backend.phoneAuthorizer.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['ssm:GetParameter'],
    resources: [`arn:aws:ssm:*:*:parameter/zulemom-care/phone-bridge-token`],
  }),
);

// ---- Reporte diario por correo (docs/NOTIFICATIONS.md) -------------------------------------------------

// Remitente (identidad verificada en SES) y URL de la app: variables de entorno de build (consola de Amplify
// Hosting o shell del sandbox), igual que ALEXA_SKILL_ID. No son secretos.
// La URL de la app sale de amplify/app-url.ts (APP_URL o la URL por defecto de la rama en Amplify Hosting).
const dailyReportFn = backend.dailyReport.resources.lambda;
for (const [key, value] of [['SES_SENDER_EMAIL', process.env.SES_SENDER_EMAIL], ['APP_URL', appUrl]] as const) {
  if (value) backend.dailyReport.addEnvironment(key, value);
  else console.warn(`${key} no definido: daily-report ${key === 'SES_SENDER_EMAIL' ? 'no enviará correos' : 'enviará correos sin enlace a la app'}.`);
}
// SES: SendEmail solo desde identidades verificadas de esta cuenta y región. También sobre los conjuntos de configuración
// (configuration-set/*): si la identidad tiene uno por omisión (por ejemplo "my-first-configuration-set"), SES lo aplica a cada
// envío y exige permiso sobre él; sin esto el correo diario fallaba con "not authorized to perform ses:SendEmail on
// configuration-set/…" aunque la identidad estuviera bien.
dailyReportFn.addToRolePolicy(
  new PolicyStatement({
    actions: ['ses:SendEmail', 'ses:SendRawEmail'],
    resources: [`arn:aws:ses:${dailyReportFn.stack.region}:${dailyReportFn.stack.account}:identity/*`, `arn:aws:ses:${dailyReportFn.stack.region}:${dailyReportFn.stack.account}:configuration-set/*`],
  }),
);
// Texto con IA: Bedrock Converse con Nova Lite (DEFAULT_SUMMARY_MODEL_ID). Si no está disponible, plantilla.
dailyReportFn.addToRolePolicy(
  new PolicyStatement({
    actions: ['bedrock:InvokeModel'],
    resources: [
      'arn:aws:bedrock:*::foundation-model/amazon.nova-lite-v1:0',
      'arn:aws:bedrock:*:*:inference-profile/us.amazon.nova-lite-v1:0',
    ],
  }),
);

// 20:00 todos los días en America/Mexico_City. EventBridge Scheduler (no una regla de EventBridge) admite zona horaria:
// la hora local no se mueve si México cambia de horario. Un reintento como máximo: un fallo no debe repetir correos.
const schedulerRole = new Role(dailyReportFn.stack, 'DailyReportSchedulerRole', { assumedBy: new ServicePrincipal('scheduler.amazonaws.com') });
dailyReportFn.grantInvoke(schedulerRole);
new CfnSchedule(dailyReportFn.stack, 'DailyReportSchedule', {
  description: 'zulemom-care: reporte diario por correo a las 20:00 America/Mexico_City',
  scheduleExpression: 'cron(0 20 * * ? *)',
  scheduleExpressionTimezone: 'America/Mexico_City',
  flexibleTimeWindow: { mode: 'OFF' },
  target: {
    arn: dailyReportFn.functionArn,
    roleArn: schedulerRole.roleArn,
    input: '{}',
    retryPolicy: { maximumRetryAttempts: 1, maximumEventAgeInSeconds: Duration.hours(1).toSeconds() },
  },
});

// ---- SMS de alertas (docs/NOTIFICATIONS.md) -----------------------------------------------------------------

// Disparador único: el DynamoDB Stream de la tabla Alert. Cubre las alertas que crean las 3 Lambdas Y las que crea la
// web directamente (Hoy.tsx), y cualquier lugar futuro, sin tocar a cada creador. Amplify habilita el stream de sus tablas.
const alertFn = backend.alertNotifier.resources.lambda;
alertFn.addEventSource(
  new DynamoEventSource(backend.data.resources.tables['Alert'], {
    startingPosition: StartingPosition.LATEST,
    batchSize: 5,
    retryAttempts: 2, // un SMS repetido es peor que uno perdido; el handler además nunca lanza por fallos de envío
    reportBatchItemFailures: true,
    filters: [FilterCriteria.filter({ eventName: FilterRule.isEqual('INSERT') })],
  }),
);
for (const [key, value] of [['SMS_ORIGINATION_IDENTITY', process.env.SMS_ORIGINATION_IDENTITY], ['SMS_CONFIGURATION_SET', process.env.SMS_CONFIGURATION_SET], ['APP_URL', appUrl]] as const) {
  if (value) backend.alertNotifier.addEnvironment(key, value);
  else if (key === 'SMS_ORIGINATION_IDENTITY') console.warn('SMS_ORIGINATION_IDENTITY no definido: alert-notifier enviará SMS sin identidad de origen (puede fallar en México).');
}
// SendTextMessage no admite restricción por el destino. Solo las identidades de origen de la cuenta, o todas si no se fijó una.
alertFn.addToRolePolicy(new PolicyStatement({ actions: ['sms-voice:SendTextMessage'], resources: ['*'] }));

const customOutputs: Record<string, string> = {};

// ---- "Necesito ayuda": revisión a los 5 minutos y enlace "Ya voy" (amplify/functions/shared/help.ts) --------------

// Si la cuidadora de turno no contesta, alert-notifier crea un horario de una sola vez (EventBridge Scheduler) que la
// vuelve a invocar con { escalateAlertId } y se borra solo. Rol del Scheduler: solo puede invocar esta Lambda.
{
  const schedulerRole = new Role(alertFn.stack, 'HelpEscalationSchedulerRole', { assumedBy: new ServicePrincipal('scheduler.amazonaws.com') });
  schedulerRole.addToPolicy(new PolicyStatement({ actions: ['lambda:InvokeFunction'], resources: [alertFn.functionArn, `${alertFn.functionArn}:*`] }));
  backend.alertNotifier.addEnvironment('HELP_SCHEDULER_ROLE_ARN', schedulerRole.roleArn);
  alertFn.addToRolePolicy(
    new PolicyStatement({
      actions: ['scheduler:CreateSchedule'],
      resources: [`arn:aws:scheduler:${alertFn.stack.region}:${alertFn.stack.account}:schedule/default/zc-ayuda-*`],
    }),
  );
  alertFn.addToRolePolicy(new PolicyStatement({ actions: ['iam:PassRole'], resources: [schedulerRole.roleArn], conditions: { StringEquals: { 'iam:PassedToService': 'scheduler.amazonaws.com' } } }));
}

// Enlace "Ya voy": Function URL pública; la página /voy/<token> de la app la llama. El token es el id aleatorio del
// NotificationLog del SMS (no se puede adivinar) y vence en 24 h. CORS: solo la URL de la app (y el sandbox local).
{
  const ackUrl = backend.helpAck.resources.lambda.addFunctionUrl({
    authType: FunctionUrlAuthType.NONE,
    cors: { allowedOrigins: [appUrl ?? '*', 'http://localhost:5173'].filter((x, i, a) => a.indexOf(x) === i), allowedMethods: [HttpMethod.GET, HttpMethod.POST], allowedHeaders: ['content-type'], maxAge: Duration.hours(1) },
  });
  customOutputs.helpAckUrl = ackUrl.url;
}

// ---- Memorial público (amplify/functions/memorial-public) ---------------------------------------------------------
// Function URL sin inicio de sesión (CORS solo la app). Solo lee fotos de memorials/ para firmarlas y escribe las velas.
backend.storage.resources.bucket.grantRead(backend.memorialPublic.resources.lambda, 'memorials/*');
backend.memorialPublic.addEnvironment('STORAGE_BUCKET_NAME', backend.storage.resources.bucket.bucketName);
{
  const url = backend.memorialPublic.resources.lambda.addFunctionUrl({
    authType: FunctionUrlAuthType.NONE,
    cors: { allowedOrigins: [appUrl ?? '*', 'http://localhost:5173'].filter((x, i, a) => a.indexOf(x) === i), allowedMethods: [HttpMethod.GET, HttpMethod.POST], allowedHeaders: ['content-type'], maxAge: Duration.hours(1) },
  });
  customOutputs.memorialPublicUrl = url.url;
}

// ---- Cuenta de la tableta (amplify/functions/shared/tablet.ts) -------------------------------------------------

// tablet-link: Function URL pública para canjear el código de /tableta (CORS solo la app) y la mutación unlinkTablet.
// Cognito: solo crear, poner contraseña, agregar al grupo y borrar, sobre el user pool de la app.
{
  const fn = backend.tabletLink.resources.lambda;
  backend.tabletLink.addEnvironment('USER_POOL_ID', backend.auth.resources.userPool.userPoolId);
  fn.addToRolePolicy(
    new PolicyStatement({
      actions: ['cognito-idp:AdminCreateUser', 'cognito-idp:AdminSetUserPassword', 'cognito-idp:AdminAddUserToGroup', 'cognito-idp:AdminDeleteUser'],
      resources: [backend.auth.resources.userPool.userPoolArn],
    }),
  );
  const url = fn.addFunctionUrl({
    authType: FunctionUrlAuthType.NONE,
    cors: { allowedOrigins: [appUrl ?? '*', 'http://localhost:5173'].filter((x, i, a) => a.indexOf(x) === i), allowedMethods: [HttpMethod.POST], allowedHeaders: ['content-type'], maxAge: Duration.hours(1) },
  });
  customOutputs.tabletLinkUrl = url.url;
}
// Las URLs que lee la web (amplify_outputs.json › custom), en una sola salida.
backend.addOutput({ custom: customOutputs });

// ---- Invitación al equipo de cuidado (docs/ARCHITECTURE.md, "Equipo de cuidado y Cognito") -------------------------

// Cognito: solo las 4 acciones que usa, solo sobre el user pool de la app. SES: igual que daily-report.
const inviteFn = backend.inviteMember.resources.lambda;
const userPool = backend.auth.resources.userPool;
backend.inviteMember.addEnvironment('USER_POOL_ID', userPool.userPoolId);
inviteFn.addToRolePolicy(
  new PolicyStatement({
    actions: ['cognito-idp:ListUsers', 'cognito-idp:AdminCreateUser', 'cognito-idp:AdminSetUserPassword', 'cognito-idp:AdminAddUserToGroup'],
    resources: [userPool.userPoolArn],
  }),
);
// Igual que daily-report: también sobre los conjuntos de configuración de SES (ver arriba).
inviteFn.addToRolePolicy(
  new PolicyStatement({
    actions: ['ses:SendEmail', 'ses:SendRawEmail'],
    resources: [`arn:aws:ses:${inviteFn.stack.region}:${inviteFn.stack.account}:identity/*`, `arn:aws:ses:${inviteFn.stack.region}:${inviteFn.stack.account}:configuration-set/*`],
  }),
);
if (process.env.SES_SENDER_EMAIL) backend.inviteMember.addEnvironment('SES_SENDER_EMAIL', process.env.SES_SENDER_EMAIL);
else console.warn('SES_SENDER_EMAIL no definido: invite-member dará acceso, pero no podrá mandar el correo de invitación.');
if (appUrl) backend.inviteMember.addEnvironment('APP_URL', appUrl);
