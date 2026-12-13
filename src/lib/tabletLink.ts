import { signIn, signOut } from 'aws-amplify/auth';
import type { LinkResult } from '../../amplify/functions/tablet-link/logic';

/**
 * Cuenta de la tableta (amplify/functions/shared/tablet.ts). La tableta guarda su usuario y contraseña (una cuenta solo
 * para ella, con acceso de lectura y a su pantalla) y vuelve a entrar sola cuando la sesión vence. Así nadie le escribe
 * nada a la persona después del primer día.
 */
const KEY = 'zc.tablet';
const SELECTED_KEY = 'zc.elderId';

export type TabletCreds = { username: string; password: string; elderId: string; elderName: string };

const found = import.meta.glob('../../amplify_outputs.json', { eager: true, import: 'default' });
const outputs = Object.values(found)[0] as { custom?: { tabletLinkUrl?: string } } | undefined;

export const readTabletCreds = (): TabletCreds | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as TabletCreds | null;
    return v?.username && v.password ? v : null;
  } catch {
    return null;
  }
};
export const forgetTablet = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* sin almacenamiento */
  }
};

/** Canjea el código de Configuración › Tableta por la cuenta de la tableta, la guarda y entra. */
export async function linkThisTablet(code: string): Promise<TabletCreds> {
  const url = outputs?.custom?.tabletLinkUrl;
  if (!url) throw new Error('La app todavía no tiene configurada la vinculación de tabletas.');
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
  const body = (await res.json()) as LinkResult & { error?: string };
  if (!res.ok || body.error) throw new Error(body.error ?? 'No se pudo vincular');
  const creds: TabletCreds = { username: body.username, password: body.password, elderId: body.elderId, elderName: body.elderName };
  localStorage.setItem(KEY, JSON.stringify(creds));
  localStorage.setItem(SELECTED_KEY, creds.elderId);
  await signInTablet(creds);
  return creds;
}

/** Entra con la cuenta guardada. Si ya había otra sesión en este navegador (de la familia), la cierra antes. */
export async function signInTablet(creds: TabletCreds): Promise<void> {
  await signOut().catch(() => undefined);
  const out = await signIn({ username: creds.username, password: creds.password });
  if (!out.isSignedIn) throw new Error('No se pudo entrar con la cuenta de la tableta.');
}
