import { useState } from 'react';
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
export default function RegisterElder({ onDone, circleOf, onCancel }: { onDone: (elderId: string) => void; circleOf?: ElderLite; onCancel?: () => void }) {
  const client = getClient();
  const { t } = useT();
  const session = useSession();
  const [name, setName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [birthYear, setBirthYear] = useState('');
  // A una persona nueva se le habla de usted hasta que la familia decida otra cosa (lo más seguro con quien no se conoce).
  const [address, setAddress] = useState<Address>('USTED');
  const [me, setMe] = useState(session.displayName ?? '');
  const [relationship, setRelationship] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setStatus(t('Escriba el nombre de la persona.', "Enter the person's name."));
    if (!circleOf && !me.trim()) return setStatus(t('Escriba su nombre.', 'Enter your name.'));
    const year = birthYear ? Number(birthYear) : null;
    if (year !== null && (!Number.isInteger(year) || year < YEAR - 120 || year > YEAR)) return setStatus(t('Revise el año de nacimiento.', 'Check the birth year.'));
    setBusy(true);
    try {
      const shown = displayName.trim() || name.trim();
      // Otra persona en el mismo círculo: hereda el círculo y sus listas de miembros (familia y cuidadora).
      if (circleOf) {
        const elder = await client.mutations.saveElder({ careCircleId: circleOf.careCircleId, fields: JSON.stringify({ name: name.trim(), displayName: shown, birthYear: year, address }) });
        const id = idOf(elder.data);
        if (elder.errors?.length || !id) return setStatus(`${t('No se pudo registrar a la persona', 'Could not register the person')}: ${elder.errors?.[0]?.message ?? t('sin respuesta', 'no response')}`);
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
      if (elder.errors?.length || !elderId) return setStatus(`${t('No se pudo registrar a la persona', 'Could not register the person')}: ${elder.errors?.[0]?.message ?? t('sin respuesta', 'no response')}`);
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
      if (member.errors?.length) return setStatus(t(`Se registró a ${shown}, pero no se pudo agregarlo a usted al equipo: ${member.errors[0].message}`, `${shown} was registered, but you could not be added to the team: ${member.errors[0].message}`));
      onDone(elderId);
    } finally {
      setBusy(false);
    }
  }

  const field = (label: string, value: string, set: (v: string) => void, hint?: string, mode?: 'numeric') => (
    <label className="cfg-field">
      <span className="cfg-label">{label}</span>
      <input value={value} onChange={(e) => set(mode ? e.target.value.replace(/\D/g, '').slice(0, 4) : e.target.value)} inputMode={mode} disabled={busy} />
      {hint && <span className="cfg-hint">{hint}</span>}
    </label>
  );

  return (
    <form className="cfg register" onSubmit={save} aria-labelledby="t-reg">
      <h2 id="t-reg">{circleOf ? t('Agregar otra persona que cuidamos', 'Add another person we care for') : t('Registrar a la persona que cuidamos', 'Register the person we care for')}</h2>
      <p className="cfg-intro">
        {circleOf
          ? t('Queda en el mismo círculo: la familia y la cuidadora del equipo la verán también. Cada persona tiene sus propias medicinas, registros y análisis; arriba se elige a quién se está viendo.', 'She stays in the same circle: the family and the team caregiver will see her too. Each person has her own medications, logs and insights; at the top you choose whom you are looking at.')
          : t('Es el primer paso. Después podrá agregar a la cuidadora y al resto de la familia en "Equipo de cuidado", y sus medicinas en "Medicinas".', 'This is the first step. Afterwards you can add the caregiver and the rest of the family in "Care team", and her medications in "Medications".')}
      </p>
      <fieldset className="cfg-contacts">
        <legend>{t('La persona', 'The person')}</legend>
        <div className="cfg-grid">
          {field(t('Nombre', 'Name'), name, setName, t('Ejemplo: María de la Luz Mercado', 'Example: María de la Luz Mercado'))}
          {field(t('Cómo la llamamos', 'What we call her'), displayName, setDisplayName, t('Aparece en saludos y avisos. Ejemplo: Zulemom o Doña Lupe.', 'Shown in greetings and alerts. Example: Zulemom or Doña Lupe.'))}
          {field(t('Año de nacimiento (opcional)', 'Birth year (optional)'), birthYear, setBirthYear, t('Ejemplo: 1940', 'Example: 1940'), 'numeric')}
        </div>
        <p className="cfg-hint">{t('Cómo le hablan la tableta y Alexa (se puede cambiar después en Configuración):', 'How the tablet and Alexa speak to her (can be changed later in Settings; the voice speaks Spanish):')}</p>
        <div className="quick-grid" role="group" aria-label={t('Cómo le hablamos', 'How we address her')}>
          {([['USTED', t('De usted', 'Formal (usted)')], ['TU', t('De tú', 'Informal (tú)')]] as const).map(([k, lab]) => (
            <button key={k} type="button" className={`btn${address === k ? ' cfg-on' : ''}`} aria-pressed={address === k} onClick={() => setAddress(k)} disabled={busy}>
              {lab}
            </button>
          ))}
        </div>
      </fieldset>
      {!circleOf && (
      <fieldset className="cfg-contacts">
        <legend>{t('Usted', 'You')}</legend>
        <div className="cfg-grid">
          {field(t('Su nombre', 'Your name'), me, setMe)}
          {field(t('Parentesco (opcional)', 'Relationship (optional)'), relationship, setRelationship, t('Ejemplo: hijo, hija, esposo', 'Example: son, daughter, spouse'))}
        </div>
      </fieldset>
      )}
      <p>
        <button type="submit" className="btn" disabled={busy}>
          {busy ? t('Registrando…', 'Registering…') : t('Registrar', 'Register')}
        </button>{' '}
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            {t('Cancelar', 'Cancel')}
          </button>
        )}{' '}
        <span role="status" aria-live="polite">{status}</span>
      </p>
    </form>
  );
}
