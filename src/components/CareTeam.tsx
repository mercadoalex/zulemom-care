import { useCallback, useEffect, useState } from 'react';
import { getClient } from '../lib/client';
import { type ElderLite } from '../lib/types';

type Member = {
  id: string;
  careCircleId: string;
  displayName: string;
  role?: 'FAMILY' | 'CAREGIVER' | null;
  relationship?: string | null;
  email?: string | null;
  phoneE164?: string | null;
  active?: boolean | null;
  cognitoSub?: string | null;
};
type Form = { id?: string; displayName: string; role: 'FAMILY' | 'CAREGIVER'; relationship: string; email: string; phoneE164: string };
const EMPTY: Form = { displayName: '', role: 'FAMILY', relationship: '', email: '', phoneE164: '' };

const ROLE_LABEL: Record<string, string> = { FAMILY: 'Familia', CAREGIVER: 'Cuidador/a' };

/**
 * "Equipo de cuidado" (/familia). Solo FAMILY agrega, edita o desactiva; la cuidadora solo ve.
 * Cada miembro se mapea a un usuario de Cognito con la mutación inviteCareMember (hoy un stub:
 * ver el TODO de amplify/functions/invite-member/handler.ts y docs/ARCHITECTURE.md).
 */
export default function CareTeam({ elder, canEdit = true }: { elder: ElderLite; canEdit?: boolean }) {
  const client = getClient();
  const [items, setItems] = useState<Member[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [status, setStatus] = useState('');

  const load = useCallback(async () => {
    const { data, errors } = await client.models.CareMember.list({ filter: { careCircleId: { eq: elder.careCircleId } } });
    if (errors?.length) return setStatus(`No se pudo cargar el equipo: ${errors[0].message}`);
    setItems([...data].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.displayName.localeCompare(b.displayName)));
  }, [client, elder.careCircleId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form || !form.displayName.trim()) return setStatus('Escriba el nombre.');
    if (!form.email.trim()) return setStatus('Escriba el correo: con él se crea el usuario.');
    const fields = {
      displayName: form.displayName.trim(),
      role: form.role,
      relationship: form.relationship.trim() || null,
      email: form.email.trim(),
      phoneE164: form.phoneE164.trim() || null,
      active: true,
    };
    const res = form.id
      ? await client.models.CareMember.update({ id: form.id, ...fields })
      // CareMember no tiene elderId (es del círculo): solo el círculo y las listas de miembros.
      : await client.models.CareMember.create({ careCircleId: elder.careCircleId, familyMembers: elder.familyMembers, caregiverMembers: elder.caregiverMembers, ...fields });
    if (res.errors?.length) return setStatus(`No se pudo guardar: ${res.errors[0].message}`);
    setStatus('Guardado.');
    setForm(null);
    void load();
  }

  async function toggle(m: Member) {
    const res = await client.models.CareMember.update({ id: m.id, active: m.active === false });
    if (res.errors?.length) return setStatus(`No se pudo cambiar: ${res.errors[0].message}`);
    void load();
  }

  async function invite(m: Member) {
    const { data, errors } = await client.mutations.inviteCareMember({ memberId: m.id });
    if (errors?.length || !data) return setStatus(`No se pudo invitar: ${errors?.[0].message ?? 'error'}`);
    setStatus(String((data as { message?: string }).message ?? 'Invitación enviada.'));
  }

  return (
    <div className="team">
      {items.length === 0 && <p className="empty">Todavía no hay miembros del equipo.</p>}
      <ul className="team-list">
        {items.map((m) => (
          <li key={m.id} className={m.active === false ? 'med inactive' : 'med'}>
            <p className="dose-head">
              {m.displayName} {m.role && <span className="tag">{ROLE_LABEL[m.role]}</span>}
              {m.relationship && <span className="tag">{m.relationship}</span>}
            </p>
            <p className="dose-state">
              {m.email}
              {m.phoneE164 ? ` · ${m.phoneE164}` : ''}
              {m.active === false ? ' · inactivo' : ''}
              {m.cognitoSub ? ' · ya aceptó' : ''}
            </p>
            <div className="dose-actions">
              {canEdit && (
                <>
                  <button type="button" className="btn" onClick={() => setForm({ displayName: m.displayName, role: m.role ?? 'FAMILY', relationship: m.relationship ?? '', email: m.email ?? '', phoneE164: m.phoneE164 ?? '', id: m.id })}>
                    Editar
                  </button>
                  <button type="button" className="btn" onClick={() => void toggle(m)}>
                    {m.active === false ? 'Reactivar' : 'Desactivar'}
                  </button>
                  {!m.cognitoSub && (
                    <button type="button" className="btn" onClick={() => void invite(m)}>
                      Invitar por correo
                    </button>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>

      {form ? (
        canEdit ? (
        <form onSubmit={save} aria-label="Miembro del equipo">
          <p>
            <label>Nombre <input required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></label>{' '}
            <label>
              Rol{' '}
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as 'FAMILY' | 'CAREGIVER' })}>
                <option value="FAMILY">Familia</option>
                <option value="CAREGIVER">Cuidador/a</option>
              </select>
            </label>{' '}
            <label>Parentesco <input placeholder="hijo, hija, cuidadora…" value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })} /></label>{' '}
            <label>Correo <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>{' '}
            <label>Teléfono <input value={form.phoneE164} onChange={(e) => setForm({ ...form, phoneE164: e.target.value })} placeholder="+525512345678" /></label>
          </p>
          <p>
            <button type="submit" className="btn">Guardar miembro</button>{' '}
            <button type="button" className="btn btn-secondary" onClick={() => setForm(null)}>Cancelar</button>
          </p>
        </form>
        ) : null
      ) : canEdit ? (
        <p>
          <button type="button" className="btn" onClick={() => setForm(EMPTY)}>
            Agregar miembro
          </button>
        </p>
      ) : null}

      <p className="team-note">
        La invitación crea el usuario de Cognito, lo agrega a su grupo (FAMILY o CAREGIVER) y lo registra en las listas de
        miembros del círculo. Hoy es un stub (no se envía ningún correo). El mapeo completo está documentado en
        docs/ARCHITECTURE.md.
      </p>
      <p role="status" aria-live="polite">{status}</p>
    </div>
  );
}
