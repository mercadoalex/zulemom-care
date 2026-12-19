import { useState } from 'react';
import type { Address } from '../../amplify/functions/shared/address';
import { getClient } from '../lib/client';
import { myIdentity } from '../lib/identity';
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
    if (!name.trim()) return setStatus('Escriba el nombre de la persona.');
    if (!circleOf && !me.trim()) return setStatus('Escriba su nombre.');
    const year = birthYear ? Number(birthYear) : null;
    if (year !== null && (!Number.isInteger(year) || year < YEAR - 120 || year > YEAR)) return setStatus('Revise el año de nacimiento.');
    setBusy(true);
    try {
      const shown = displayName.trim() || name.trim();
      // Otra persona en el mismo círculo: hereda el círculo y sus listas de miembros (familia y cuidadora).
      if (circleOf) {
        const elder = await client.mutations.saveElder({ careCircleId: circleOf.careCircleId, fields: JSON.stringify({ name: name.trim(), displayName: shown, birthYear: year, address }) });
        const id = idOf(elder.data);
        if (elder.errors?.length || !id) return setStatus(`No se pudo registrar a la persona: ${elder.errors?.[0]?.message ?? 'sin respuesta'}`);
        return onDone(id);
      }
      const identity = await myIdentity(session);
      if (!identity) return setStatus('No se pudo leer su sesión. Cierre sesión y vuelva a entrar.');
      const familyMembers = [identity];
      const caregiverMembers: string[] = [];
      // Quien registra a la persona es el administrador del círculo (uno solo; ver docs/ARCHITECTURE.md).
      const circle = await client.models.CareCircle.create({ name: `Familia de ${shown}`, adminIdentity: identity, familyMembers, caregiverMembers });
      if (circle.errors?.length || !circle.data) return setStatus(`No se pudo crear el círculo: ${circle.errors?.[0]?.message ?? 'sin respuesta'}`);
      // El servidor comprueba que quien llama sea el administrador del círculo recién creado y copia las listas de miembros.
      const elder = await client.mutations.saveElder({ careCircleId: circle.data.id, fields: JSON.stringify({ name: name.trim(), displayName: shown, birthYear: year, address }) });
      const elderId = idOf(elder.data);
      if (elder.errors?.length || !elderId) return setStatus(`No se pudo registrar a la persona: ${elder.errors?.[0]?.message ?? 'sin respuesta'}`);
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
      if (member.errors?.length) return setStatus(`Se registró a ${shown}, pero no se pudo agregarlo a usted al equipo: ${member.errors[0].message}`);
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
      <h2 id="t-reg">{circleOf ? 'Agregar otra persona que cuidamos' : 'Registrar a la persona que cuidamos'}</h2>
      <p className="cfg-intro">
        {circleOf
          ? 'Queda en el mismo círculo: la familia y la cuidadora del equipo la verán también. Cada persona tiene sus propias medicinas, registros y análisis; arriba se elige a quién se está viendo.'
          : 'Es el primer paso. Después podrá agregar a la cuidadora y al resto de la familia en "Equipo de cuidado", y sus medicinas en "Medicinas".'}
      </p>
      <fieldset className="cfg-contacts">
        <legend>La persona</legend>
        <div className="cfg-grid">
          {field('Nombre', name, setName, 'Ejemplo: María de la Luz Mercado')}
          {field('Cómo la llamamos', displayName, setDisplayName, 'Aparece en saludos y avisos. Ejemplo: Zulemom o Doña Lupe.')}
          {field('Año de nacimiento (opcional)', birthYear, setBirthYear, 'Ejemplo: 1940', 'numeric')}
        </div>
        <p className="cfg-hint">Cómo le hablan la tableta y Alexa (se puede cambiar después en Configuración):</p>
        <div className="quick-grid" role="group" aria-label="Cómo le hablamos">
          {([['USTED', 'De usted'], ['TU', 'De tú']] as const).map(([k, label]) => (
            <button key={k} type="button" className={`btn${address === k ? ' cfg-on' : ''}`} aria-pressed={address === k} onClick={() => setAddress(k)} disabled={busy}>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      {!circleOf && (
      <fieldset className="cfg-contacts">
        <legend>Usted</legend>
        <div className="cfg-grid">
          {field('Su nombre', me, setMe)}
          {field('Parentesco (opcional)', relationship, setRelationship, 'Ejemplo: hijo, hija, esposo')}
        </div>
      </fieldset>
      )}
      <p>
        <button type="submit" className="btn" disabled={busy}>
          {busy ? 'Registrando…' : 'Registrar'}
        </button>{' '}
        {onCancel && (
          <button type="button" className="btn" onClick={onCancel} disabled={busy}>
            Cancelar
          </button>
        )}{' '}
        <span role="status" aria-live="polite">{status}</span>
      </p>
    </form>
  );
}
