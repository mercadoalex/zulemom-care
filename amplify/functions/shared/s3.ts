import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const s3 = new S3Client({});

/**
 * URL prefirmada HTTPS (puerto 443) para S3.
 * Una URL prefirmada con credenciales de rol de Lambda caduca cuando caducan esas credenciales
 * (del orden de 1 a 6 horas), aunque se pida más. Por eso la URL se genera justo antes de reproducir.
 */
export async function presignGet(bucket: string, key: string, expiresInSec = 3600): Promise<string> {
  return getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: expiresInSec });
}
