import type { AppSyncResolverHandler } from 'aws-lambda';
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';

type Args = { key: string };
type ParsedMedication = {
  name: string;
  dose?: string;
  instructions?: string;
  schedule?: string[]; // "HH:mm"
};
type Result = { medications: ParsedMedication[]; warnings: string[] };

const s3 = new S3Client({});
const bedrock = new BedrockRuntimeClient({});

const PROMPT = `Eres un asistente que lee recetas médicas. Extrae los medicamentos.
Responde SOLO con JSON: {"medications":[{"name":string,"dose":string,"instructions":string,"schedule":["HH:mm"]}],"warnings":[string]}.
Si algo no es legible, no lo inventes: agrégalo a "warnings".`;

export const handler: AppSyncResolverHandler<Args, Result> = async (event) => {
  const { key } = event.arguments;

  // Validación en el borde de confianza: solo claves bajo prescriptions/.
  if (!key.startsWith('prescriptions/') || key.includes('..')) {
    throw new Error('Clave S3 inválida');
  }
  // TODO: verificar que el {entity_id} de la clave pertenezca al usuario que llama.

  const bucket = process.env.STORAGE_BUCKET_NAME; // inyectada en backend.ts
  if (!bucket) throw new Error('STORAGE_BUCKET_NAME no configurada');

  const obj = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const bytes = await obj.Body?.transformToByteArray();
  if (!bytes) throw new Error('No se pudo leer la imagen');

  // TODO: detectar el formato real (jpeg/png/webp) en vez de asumir por extensión.
  const format = key.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';

  const res = await bedrock.send(
    new ConverseCommand({
      modelId: process.env.BEDROCK_MODEL_ID,
      messages: [{ role: 'user', content: [{ image: { format, source: { bytes } } }, { text: PROMPT }] }],
      inferenceConfig: { maxTokens: 1000, temperature: 0 },
    }),
  );

  const text = res.output?.message?.content?.find((c) => 'text' in c)?.text ?? '';
  // TODO: validar el JSON con un esquema (zod) y reintentar si es inválido.
  // TODO: la receta es una sugerencia; la familia debe confirmar antes de crear Medications.
  try {
    const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    return JSON.parse(json) as Result;
  } catch {
    return { medications: [], warnings: ['No se pudo interpretar la respuesta del modelo'] };
  }
};
