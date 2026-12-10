import { defineBackend } from '@aws-amplify/backend';
import { PolicyStatement, ServicePrincipal } from 'aws-cdk-lib/aws-iam';
import { auth } from './auth/resource';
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
});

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

// speak: Amazon Polly (SynthesizeSpeech no admite restricción por recurso).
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

// phoneAuthorizer: lee el token del puente telefónico de SSM (SecureString).
backend.phoneAuthorizer.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: ['ssm:GetParameter'],
    resources: [`arn:aws:ssm:*:*:parameter/zulemom-care/phone-bridge-token`],
  }),
);
