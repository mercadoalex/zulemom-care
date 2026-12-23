import { useCallback, useEffect, useState } from 'react';
import { makeTabletCode, TABLET_CODE_MIN } from '../../amplify/functions/shared/tablet';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { elderName, type ElderLite } from '../lib/types';
import { useConfirm } from '../lib/confirm';

type Link = { id: string; code: string; status?: 'PENDING' | 'LINKED' | 'REVOKED' | null; name?: string | null; expiresAt: string; linkedAt?: string | null; createdAt: string };

/** Entero al azar en [0, n) con crypto (el código es la credencial de la tableta). */
const rand = (n: number) => {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return b[0] % n;
};

/**
 * Configuración › Tableta (solo el administrador). Genera el código para vincular la tableta de la persona, muestra las
 * tabletas vinculadas y las desvincula (unlinkTablet: borra su cuenta y la quita del círculo). Ver shared/tablet.ts.
 */
export default function TabletLinks({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t } = useT();
  const ask = useConfirm();
  const [links, setLinks] = useState<Link[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const name = elderName(elder);
  const [now, setNow] = useState(0);

  useEffect(() => {
    let alive = true;
    void client.models.TabletLink.listTabletLinkByElderId({ elderId: elder.id }).then(({ data }) => {
      if (!alive) return;
      setLinks([...(data as Link[])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setNow(Date.now());
    });
    return () => {
      alive = false;
    };
  }, [client, elder.id, version]);

  // Mientras haya un código pendiente, se revisa cada 5 s: cuando la tableta lo use, aparece como vinculada.
  const pending = links.find((l) => l.status === 'PENDING' && new Date(l.expiresAt).getTime() > now);
  useEffect(() => {
    if (!pending) return;
    const id = setInterval(reload, 5_000);
    return () => clearInterval(id);
  }, [pending, reload]);

  async function generate() {
    setBusy(true);
    setStatus('');
    const { errors } = await client.models.TabletLink.create({
      careCircleId: elder.careCircleId,
      elderId: elder.id,
      code: makeTabletCode(rand),
      expiresAt: new Date(Date.now() + TABLET_CODE_MIN * 60_000).toISOString(),
      status: 'PENDING',
      name: t(`Tableta de ${name}`, `${name}'s tablet`),
      familyMembers: elder.familyMembers,
    });
    setBusy(false);
    if (errors?.length) return setStatus(`${t('No se pudo generar el código', 'Could not create the code')}: ${friendlyError(errors[0].message, t)}`);
    reload();
  }

  async function unlink(l: Link) {
    if (!(await ask({ title: t(`¿Desvincular «${l.name ?? 'la tableta'}»?`, `Unlink "${l.name ?? 'the tablet'}"?`), body: t(`Dejará de mostrar la pantalla de ${name} hasta que la vuelvan a vincular.`, `It will stop showing ${name}'s screen until it is linked again.`), confirmLabel: t('Desvincular', 'Unlink') }))) return;
    setBusy(true);
    const { errors } = await client.mutations.unlinkTablet({ linkId: l.id });
    setBusy(false);
    if (errors?.length) return setStatus(`${t('No se pudo desvincular', 'Could not unlink')}: ${friendlyError(errors[0].message, t)}`);
    setStatus(t('Tableta desvinculada.', 'Tablet unlinked.'));
    reload();
  }

  const linked = links.filter((l) => l.status === 'LINKED');
  const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');

  return (
    <div className="team">
      <p className="cfg-intro">
        {t(
          `La tableta de ${name} tiene su propia cuenta: solo abre su pantalla, entra sola y nadie tiene que escribirle contraseñas. Se vincula una vez con un código.`,
          `${name}'s tablet has its own account: it only opens her screen, signs in by itself and nobody has to type passwords. It is linked once with a code.`,
        )}
      </p>

      {linked.length === 0 && !pending && <p className="empty">{t('Todavía no hay una tableta vinculada.', 'No tablet linked yet.')}</p>}
      <ul className="team-list">
        {linked.map((l) => (
          <li key={l.id} className="med">
            <p className="dose-head">{l.name ?? t('Tableta', 'Tablet')} <span className="tag tag-on">{t('Vinculada', 'Linked')}</span></p>
            <p className="dose-state">{t('Desde', 'Since')} {when(l.linkedAt)}</p>
            <div className="dose-actions">
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void unlink(l)}>{t('Desvincular', 'Unlink')}</button>
            </div>
          </li>
        ))}
      </ul>

      {pending ? (
        <div className="ui-card tablet-code-card" role="status">
          <p className="cfg-label">{t('Código para la tableta', 'Code for the tablet')}</p>
          <p className="tablet-code">{pending.code}</p>
          <ol className="tablet-steps">
            <li>{t('En la tableta, abra Chrome y entre a:', 'On the tablet, open Chrome and go to:')} <strong>{window.location.origin}/tableta</strong></li>
            <li>{t('Escriba este código y toque «Vincular».', 'Type this code and tap "Link".')}</li>
            <li>{t('Listo: la tableta abre la pantalla de', 'Done: the tablet opens the screen for')} {name}.</li>
          </ol>
          <p className="cfg-hint">{t(`Vence a las ${new Date(pending.expiresAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} y sirve una sola vez.`, `Expires at ${new Date(pending.expiresAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })} and works only once.`)}</p>
        </div>
      ) : (
        <p>
          <button type="button" className="btn" disabled={busy} onClick={() => void generate()}>
            {linked.length ? t('Vincular otra tableta', 'Link another tablet') : t('Vincular la tableta', 'Link the tablet')}
          </button>
        </p>
      )}
      {__DEMO__ && <p className="cfg-hint">{t('En el modo demo el código se genera, pero no hay cuentas: la tableta del demo es /zulemom.', 'In demo mode the code is generated, but there are no accounts: the demo tablet is /zulemom.')}</p>}
      <p role="status" aria-live="polite">{status}</p>
    </div>
  );
}
