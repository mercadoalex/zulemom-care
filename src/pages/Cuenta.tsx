import { useEffect, useState } from 'react';
import Icon from '../components/Icon';
import { getClient } from '../lib/client';
import NotificationPrefs from '../components/NotificationPrefs';
import { useT } from '../lib/i18n';
import { useConfirm } from '../lib/confirm';
import { readTabletCreds } from '../lib/tabletLink';
import { useRole } from '../lib/roles';
import { MEMBER_NAME_CHANGED, useSession } from '../lib/session';
import { elderName } from '../lib/types';
import { useAdmin } from '../lib/useAdmin';
import Modal from '../components/Modal';
import Field from '../components/Field';
import SubmitButton from '../components/SubmitButton';
import FormStatus, { type Result } from '../components/FormStatus';
import { friendlyError } from '../lib/friendlyError';
import { MEMBER_LIMITS, validateMember } from '../../amplify/functions/shared/member-validation';
import { useElder } from '../lib/useElder';

/**
 * Mi cuenta (enlace "Hola, …" del encabezado): lo de cada quien, sea o no administrador. Sus datos, su papel y sus
 * propios avisos (correo diario, SMS, horas de silencio). Lo del círculo vive en Configuración (solo el administrador).
 */
export default function Cuenta() {
  const { t, lang } = useT();
  const role = useRole();
  const { displayName, email, signOut, signOutEverywhere, sub } = useSession();
  const ask = useConfirm();
  const isTablet = !!readTabletCreds();
  const client = getClient();
  // Su nombre en el equipo de cuidado. La familia lo cambia aquí; a la cuidadora se lo cambia el administrador.
  const [mine, setMine] = useState<{ id: string; displayName: string }[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [result, setResult] = useState<Result>(null);
  const [nameError, setNameError] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!sub) return;
    let alive = true;
    client.models.CareMember.list({ filter: { cognitoSub: { eq: sub } }, limit: 1000 }).then(({ data }) => alive && setMine(data.filter((m) => m.active !== false)));
    return () => {
      alive = false;
    };
  }, [client, sub]);
  const checkName = (v: string) => {
    const e = validateMember({ displayName: v }, { partial: true }).displayName;
    setNameError(e ? (lang === 'en' ? e.en : e.es) : '');
    return !e;
  };
  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const name = (editing ?? '').trim();
    // Se valida antes de enviar (el servidor repite las mismas reglas).
    if (!checkName(name)) return document.getElementById('f-myname')?.focus();
    setSaving(true);
    try {
      // La misma persona puede estar en varios círculos: se cambia en todos.
      const res = await client.mutations.renameMe({ name });
      if (res.errors?.length) return setNameError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(res.errors[0].message, t)}`);
      setMine(mine.map((m) => ({ ...m, displayName: name })));
      setEditing(null);
      setResult({ kind: 'ok', text: t('Nombre guardado.', 'Name saved.') });
      window.dispatchEvent(new Event(MEMBER_NAME_CHANGED));
    } catch (err) {
      setNameError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setSaving(false);
    }
  }
  const { elder, elders, elderId, setElderId } = useElder();
  const { isAdmin } = useAdmin();
  const roleText = role === 'FAMILY' ? t('Familia', 'Family') : role === 'CAREGIVER' ? t('Cuidador/a', 'Caregiver') : t('Sin rol asignado', 'No role assigned');

  return (
    <section className="config" aria-labelledby="t-cuenta">
      <h1 id="t-cuenta">{t('Mi cuenta', 'My account')}</h1>
      <FormStatus result={result} />
      <Modal open={editing !== null} title={t('Cambiar mi nombre', 'Change my name')} onClose={() => !saving && setEditing(null)} busy={saving}>
        <form onSubmit={(e) => void saveName(e)} noValidate className="modal-form" aria-label={t('Mi nombre', 'My name')}>
          <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
          <Field name="myname" label={t('Nombre', 'Name')} required error={nameError} hint={t(`Solo letras. Hasta ${MEMBER_LIMITS.name} caracteres.`, `Letters only. Up to ${MEMBER_LIMITS.name} characters.`)}>
            {(p) => <input {...p} name="myname" value={editing ?? ''} maxLength={MEMBER_LIMITS.name} autoComplete="off" onChange={(e) => setEditing(e.target.value)} onBlur={() => checkName((editing ?? '').trim())} />}
          </Field>
          <div className="modal-actions">
            <SubmitButton busy={saving}>{t('Guardar', 'Save')}</SubmitButton>
            <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setEditing(null)}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </form>
      </Modal>

      <div className="ui-card cfg-me">
        <span className="cfg-me-ico" aria-hidden="true"><Icon name="user" size={32} /></span>
        <dl className="cfg-account">
          <dt>{t('Nombre', 'Name')}</dt>
          <dd>
            {mine[0]?.displayName || displayName || '—'}{' '}
            {role === 'FAMILY' && mine.length > 0 && (
              <button type="button" className="ui-btn ui-btn-ghost" onClick={() => { setResult(null); setNameError(''); setEditing(mine[0].displayName); }}>{t('Cambiar', 'Change')}</button>
            )}
            {role === 'CAREGIVER' && <span className="cfg-hint"> {t('Si su nombre está mal, pídale al administrador que lo cambie.', 'If your name is wrong, ask the admin to change it.')}</span>}
          </dd>
          {email && (
            <>
              <dt>{t('Correo', 'Email')}</dt>
              <dd>{email}</dd>
            </>
          )}
          <dt>{t('Papel', 'Role')}</dt>
          <dd>
            {roleText}
            {isAdmin && <span className="tag tag-admin">{t('Administrador del círculo', 'Circle admin')}</span>}
          </dd>
        </dl>
        {signOut && (
          <button type="button" className="ui-btn ui-btn-secondary" onClick={signOut}>
            <Icon name="logout" size={20} /> {t('Cerrar sesión', 'Sign out')}
          </button>
        )}
        {signOutEverywhere && !isTablet && (
          <>
            <button
              type="button"
              className="ui-btn ui-btn-secondary"
              onClick={async () => {
                const ok = await ask({
                  title: t('¿Cerrar sesión en todos los dispositivos?', 'Sign out on all devices?'),
                  body: t('Se cierra tu sesión en el celular, la computadora y cualquier otro navegador donde hayas entrado, incluido este. Tendrás que volver a entrar con tu correo y contraseña. Una sesión ya abierta puede seguir funcionando hasta una hora.', 'Your session ends on your phone, computer and any other browser where you signed in, including this one. You will need to sign in again. A session already open may keep working for up to an hour.'),
                  confirmLabel: t('Cerrar en todos', 'Sign out everywhere'),
                  danger: true,
                });
                if (!ok) return;
                setResult(null);
                try {
                  await signOutEverywhere();
                } catch (e) {
                  // Sin conexión o Cognito falló: se avisa, y se ofrece al menos cerrar la de este navegador.
                  setResult({ kind: 'error', text: `${t('No se pudo cerrar la sesión en los demás dispositivos. Revise su conexión e inténtelo de nuevo, o cierre al menos la de este navegador con «Cerrar sesión»', 'Could not sign out on the other devices. Check your connection and try again, or at least sign out of this browser with “Sign out”')}: ${friendlyError(e instanceof Error ? e.message : undefined, t)}` });
                }
              }}
            >
              <Icon name="logout" size={20} /> {t('Cerrar sesión en todos los dispositivos', 'Sign out on all devices')}
            </button>
            <p className="cfg-hint">{t('Úsalo si perdiste un celular o dejaste tu sesión abierta en una computadora ajena.', 'Use it if you lost a phone or left your session open on someone else’s computer.')}</p>
          </>
        )}
      </div>

      {elder && (
        <>
          <h2 className="cfg-h2"><Icon name="bell" size={24} /> {t('Mis avisos', 'My notifications')}</h2>
          {elders.length > 1 && (
            <p>
              <label>
                {t('Persona', 'Person')}{' '}
                <select value={elderId} onChange={(e) => setElderId(e.target.value)}>
                  {elders.map((e) => <option key={e.id} value={e.id}>{elderName(e)}</option>)}
                </select>
              </label>
            </p>
          )}
          <NotificationPrefs key={elder.id} elder={elder} canEdit={false} onlyMine />
        </>
      )}

      {!isAdmin && (
        <p className="help">
          {t(
            'Los datos de la persona, el equipo y los avisos de los demás los cambia el administrador del círculo (quien la registró). Si algo está mal, avísele.',
            "The person's details, the team and other people's notifications are changed by the circle admin (whoever registered them). If something is wrong, let them know.",
          )}
        </p>
      )}
      <p className="cfg-hint"><a href="/privacidad">{t('Aviso de privacidad', 'Privacy notice')}</a></p>
    </section>
  );
}
