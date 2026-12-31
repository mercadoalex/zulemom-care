import { useState } from 'react';
import Modal from './Modal';
import Field from './Field';
import SubmitButton from './SubmitButton';
import { friendlyError } from '../lib/friendlyError';
import { ELDER_LIMITS, validateElder } from '../../amplify/functions/shared/elder-validation';
import { validateMember } from '../../amplify/functions/shared/member-validation';
import type { Address } from '../../amplify/functions/shared/address';
import { getClient } from '../lib/client';
import { myIdentity } from '../lib/identity';
import { useT } from '../lib/i18n';
import { idOf } from '../lib/jsonResult';
import { useSession } from '../lib/session';
import type { ElderLite } from '../lib/types';

const YEAR = new Date().getFullYear();

/**
 * Alta de la persona que se cuida (/configuracion, solo FAMILY, cuando todavía no hay ninguna). Crea el círculo de
 * cuidado con quien la registra como familia, la persona mayor y su registro en el equipo (CareMember ligado a su
 * cuenta). La cuidadora y el resto de la familia se agregan después en "Equipo de cuidado".
 */
export default function RegisterElder({ onDone, circleOf, circleId, onCancel }: { onDone: (elderId: string) => void; circleOf?: ElderLite; circleId?: string; onCancel?: () => void }) {
  const client = getClient();
  // El círculo al que se agrega: el de otra persona, o uno que se quedó sin personas.
  const circleKey = circleOf?.careCircleId ?? circleId;
  const { t, lang } = useT();
  const session = useSession();
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [birthYear, setBirthYear] = useState('');
  // A una persona nueva se le habla de usted hasta que la familia decida otra cosa (lo más seguro con quien no se conoce).
  const [address, setAddress] = useState<Address>('USTED');
  const [me, setMe] = useState(session.displayName ?? '');
  const [relationship, setRelationship] = useState('');
  // Agregar otra persona abre la ventana de inmediato; el primer registro la abre con un botón.
  const [open, setOpen] = useState(!!circleKey);
  const [errors, setErrors] = useState<Record<string, { es: string; en: string }>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const setStatus = setFormError;
  const msg = (e?: { es: string; en: string }) => (e ? (lang === 'en' ? e.en : e.es) : '');
  const found = () => ({
    ...validateElder({ name, displayName, birthYear }, { nowYear: YEAR }),
    ...(circleKey ? {} : Object.fromEntries(Object.entries(validateMember({ displayName: me, relationship }, { partial: true })).map(([k, v]) => [k === 'displayName' ? 'me' : k, v]))),
  }) as Record<string, { es: string; en: string }>;
  const check = (k: string) => () => setErrors((prev) => { const next = { ...prev }; const e = found()[k]; if (e) next[k] = e; else delete next[k]; return next; });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    // Primero se valida aquí, antes de enviar: el servidor repite las mismas reglas.
    const errs = found();
    if (Object.keys(errs).length) {
      setErrors(errs);
      setFormError(t(`Revise ${Object.keys(errs).length === 1 ? 'el campo marcado' : 'los campos marcados'} antes de registrar.`, `Please fix ${Object.keys(errs).length === 1 ? 'the field marked' : 'the fields marked'} before registering.`));
      const first = ['name', 'displayName', 'birthYear', 'me', 'relationship'].find((k) => errs[k]);
      document.getElementById(`f-${first}`)?.focus();
      return;
    }
    setFormError('');
    const year = birthYear ? Number(birthYear) : null;
    setBusy(true);
    try {
      const shown = displayName.trim() || name.trim();
      // Otra persona en el mismo círculo: hereda el círculo y sus listas de miembros (familia y cuidadora).
      if (circleKey) {
        const elder = await client.mutations.saveElder({ careCircleId: circleKey, fields: JSON.stringify({ name: name.trim(), displayName: shown, birthYear: year, address }) });
        const id = idOf(elder.data);
        if (elder.errors?.length || !id) return setStatus(`${t('No se pudo registrar a la persona', 'Could not register the person')}: ${friendlyError(elder.errors?.[0]?.message, t) || t('sin respuesta', 'no response')}`);
        setOpen(false);
        return onDone(id);
      }
      const identity = await myIdentity(session);
      if (!identity) return setStatus(t('No se pudo leer su sesión. Cierre sesión y vuelva a entrar.', 'Could not read your session. Sign out and sign in again.'));
      const familyMembers = [identity];
      const caregiverMembers: string[] = [];
      // Quien registra a la persona es el administrador del círculo (uno solo; ver docs/ARCHITECTURE.md).
      const circle = await client.models.CareCircle.create({ name: `Familia de ${shown}`, adminIdentity: identity, familyMembers, caregiverMembers });
      if (circle.errors?.length || !circle.data) return setStatus(`${t('No se pudo crear el círculo', 'Could not create the circle')}: ${circle.errors?.[0]?.message ?? t('sin respuesta', 'no response')}`);
      // El servidor comprueba que quien llama sea el administrador del círculo recién creado y copia las listas de miembros.
      const elder = await client.mutations.saveElder({ careCircleId: circle.data.id, fields: JSON.stringify({ name: name.trim(), displayName: shown, birthYear: year, address }) });
      const elderId = idOf(elder.data);
      if (elder.errors?.length || !elderId) return setStatus(`${t('No se pudo registrar a la persona', 'Could not register the person')}: ${friendlyError(elder.errors?.[0]?.message, t) || t('sin respuesta', 'no response')}`);
      const member = await client.mutations.saveMember({
        careCircleId: circle.data.id,
        fields: JSON.stringify({
          displayName: me.trim(),
          role: 'FAMILY',
          relationship: relationship.trim() || null,
          email: session.email ?? null,
          cognitoSub: session.sub ?? null,
          active: true,
        }),
      });
      if (member.errors?.length) return setStatus(t(`Se registró a ${shown}, pero no se pudo agregarlo a usted al equipo: ${friendlyError(member.errors[0].message, t)}`, `${shown} was registered, but you could not be added to the team: ${friendlyError(member.errors[0].message, t)}`));
      setOpen(false);
      onDone(elderId);
    } catch (err) {
      setStatus(`${t('No se pudo registrar', 'Could not register')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setBusy(false);
    }
  }

  const title = circleKey ? t('Agregar otra persona que cuidamos', 'Add another person we care for') : t('Registrar a la persona que cuidamos', 'Register the person we care for');
  const close = () => {
    if (busy) return;
    setOpen(false);
    onCancel?.();
  };
  const input = (id: string, value: string, set: (v: string) => void, extra: { max: number; numeric?: boolean }) => (p: object) => (
    <input {...p} name={id} value={value} maxLength={extra.max} autoComplete="off" inputMode={extra.numeric ? 'numeric' : undefined} disabled={busy}
      onChange={(e) => set(extra.numeric ? e.target.value.replace(/\D/g, '').slice(0, 4) : e.target.value)} onBlur={check(id)} />
  );

  return (
    <section className="cfg register" aria-labelledby="t-reg">
      <h2 id="t-reg">{title}</h2>
      <p className="cfg-intro">
        {circleKey
          ? t('Queda en el mismo círculo: la familia y la cuidadora del equipo la verán también. Cada persona tiene sus propias medicinas, registros y análisis; arriba se elige a quién se está viendo.', 'She stays in the same circle: the family and the team caregiver will see her too. Each person has her own medications, logs and insights; at the top you choose whom you are looking at.')
          : t('Es el primer paso. Después podrá agregar a la cuidadora y al resto de la familia en "Equipo de cuidado", y sus medicinas en "Medicinas".', 'This is the first step. Afterwards you can add the caregiver and the rest of the family in "Care team", and her medications in "Medications".')}
      </p>
      {!open && <p><button type="button" className="btn" onClick={() => setOpen(true)}>{title}</button></p>}
      <Modal open={open} title={title} onClose={close} busy={busy}>
        <form className="modal-form" onSubmit={save} noValidate aria-label={title}>
          <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <fieldset className="cfg-contacts">
            <legend>{t('La persona', 'The person')}</legend>
            <Field name="name" label={t('Nombre', 'Name')} required error={msg(errors.name)} hint={t('Solo letras. Ejemplo: María de la Luz Mercado', 'Letters only. Example: María de la Luz Mercado')}>{input('name', name, setName, { max: ELDER_LIMITS.name })}</Field>
            <Field name="displayName" label={t('Cómo la llamamos', 'What we call her')} error={msg(errors.displayName)} hint={t('Opcional. Aparece en saludos y avisos. Ejemplo: Zulemom o Doña Lupe.', 'Optional. Shown in greetings and alerts. Example: Zulemom or Doña Lupe.')}>{input('displayName', displayName, setDisplayName, { max: ELDER_LIMITS.displayName })}</Field>
            <Field name="birthYear" label={t('Año de nacimiento', 'Birth year')} error={msg(errors.birthYear)} hint={t('Opcional. Cuatro cifras, por ejemplo 1940.', 'Optional. Four digits, for example 1940.')}>{input('birthYear', birthYear, setBirthYear, { max: 4, numeric: true })}</Field>
            <p className="cfg-hint">{t('Cómo le hablan la tableta y Alexa (se puede cambiar después en Configuración):', 'How the tablet and Alexa speak to her (can be changed later in Settings; the voice speaks Spanish):')}</p>
            <div className="quick-grid" role="group" aria-label={t('Cómo le hablamos', 'How we address her')}>
              {([['USTED', t('De usted', 'Formal (usted)')], ['TU', t('De tú', 'Informal (tú)')]] as const).map(([k, lab]) => (
                <button key={k} type="button" className={`btn${address === k ? ' cfg-on' : ''}`} aria-pressed={address === k} onClick={() => setAddress(k)} disabled={busy}>
                  {lab}
                </button>
              ))}
            </div>
          </fieldset>
          {!circleKey && (
            <fieldset className="cfg-contacts">
              <legend>{t('Usted', 'You')}</legend>
              <Field name="me" label={t('Su nombre', 'Your name')} required error={msg(errors.me)} hint={t('Solo letras.', 'Letters only.')}>{input('me', me, setMe, { max: 80 })}</Field>
              <Field name="relationship" label={t('Parentesco', 'Relationship')} error={msg(errors.relationship)} hint={t('Opcional. Ejemplo: hijo, hija, esposo', 'Optional. Example: son, daughter, spouse')}>{input('relationship', relationship, setRelationship, { max: 40 })}</Field>
            </fieldset>
          )}
          <div className="modal-actions">
            <SubmitButton busy={busy} busyLabel={t('Registrando…', 'Registering…')}>{t('Registrar', 'Register')}</SubmitButton>
            <button type="button" className="btn btn-secondary" onClick={close} disabled={busy}>{t('Cancelar', 'Cancel')}</button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
