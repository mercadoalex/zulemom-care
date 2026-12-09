import { GetParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { timingSafeEqual } from 'node:crypto';

const ssm = new SSMClient({});
const PARAM = process.env.PHONE_BRIDGE_TOKEN_PARAM ?? '/zulemom-care/phone-bridge-token';

let cached: { token: string; at: number } | undefined;
async function expectedToken(): Promise<string> {
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached.token;
  try {
    const res = await ssm.send(new GetParameterCommand({ Name: PARAM, WithDecryption: true }));
    cached = { token: res.Parameter?.Value ?? '', at: Date.now() };
  } catch {
    cached = { token: '', at: Date.now() }; // sin parámetro: falla cerrado
  }
  return cached.token;
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

type AuthEvent = { authorizationToken?: string };

export const handler = async (event: AuthEvent) => {
  const expected = await expectedToken();
  const given = (event.authorizationToken ?? '').replace(/^Bearer /i, '');
  const ok = expected.length >= 24 && safeEqual(given, expected); // exige un token largo
  return {
    isAuthorized: ok,
    resolverContext: { bridge: ok ? 'true' : 'false' },
    ttlOverride: 300,
  };
};
