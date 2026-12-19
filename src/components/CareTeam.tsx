import { useCallback, useEffect, useState } from 'react';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { useFocusOnOpen } from '../lib/useFocusOnOpen';
import { type ElderLite } from '../lib/types';
import { notifyEldersChanged } from '../lib/useElder';
import type { InviteResult } from '../../amplify/functions/invite-member/logic';
import { hoursText, workDaysText } from '../../amplify/functions/shared/coverage';
import { minutesOf } from '../../amplify/functions/shared/time';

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
  invitedAt?: string | null;
  workDays?: (number | null)[] | null;
  workFrom?: string | null;
  workTo?: string | null;
};
/** `workDays`, `workFrom`, `workTo`: horario de una cuidadora (días 0 = domingo; horas "HH:mm"). */
type Form = { id?: string; displayName: string; role: 'FAMILY' | 'CAREGIVER'; relationship: string; email: string; phoneE164: string; workDays: number[]; workFrom: string; workTo: string };
const EMPTY: Form = { displayName: '', role: 'FAMILY', relationship: '', email: '', phoneE164: '', workDays: [], workFrom: '', workTo: '' };
/** Lunes primero, como se piensa la semana. */
const WEEK: { d: number; es: string; en: string }[] = [
  { d: 1, es: 'Lun', en: 'Mon' }, { d: 2, es: 'Mar', en: 'Tue' }, { d: 3, es: 'Mié', en: 'Wed' }, { d: 4, es: 'Jue', en: 'Thu' },
  { d: 5, es: 'Vie', en: 'Fri' }, { d: 6, es: 'Sáb', en: 'Sat' }, { d: 0, es: 'Dom', en: 'Sun' },
];

/**
 * "Equipo de cuidado" (Configuración). Solo la familia agrega, edita, desactiva e invita; la cuidadora solo ve.
 * "Invitar" llama a inviteCareMember (amplify/functions/invite-member): crea la cuenta de Cognito, la agrega al grupo
 * de su rol y al círculo, y manda el correo con la contraseña temporal. Ver docs/ARCHITECTURE.md.
 */
export default function CareTeam({ elder, canEdit = true }: { elder: ElderLite; canEdit?: boolean }) {
  const client = getClient();
  const { t, lang } = useT();
  const [items, setItems] = useState<Member[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const formRef = useFocusOnOpen<HTMLFormElement>(form ? (form.id ?? 'nuevo') : null);

  const roleLabel = (r?: string | null) => (r === 'CAREGIVER' ? t('Cuidador/a', 'Caregiver') : t('Familia', 'Family'));
  const when = (iso: string) => new Date(iso).toLocaleString(lang === 'en' ? 'en-US' : 'es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const load = useCallback(async () => {
    const { data, errors } = await client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: elder.careCircleId });
    if (errors?.length) return setStatus(`${t('No se pudo cargar el equipo', 'Could not load the team')}: ${errors[0].message}`);
    setItems([...data].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.displayName.localeCompare(b.displayName)));
  }, [client, elder.careCircleId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form || !form.displayName.trim()) return setStatus(t('Escriba el nombre.', 'Enter the name.'));
    if (!form.email.trim()) return setStatus(t('Escriba el correo: con él se invita y se entra a la app.', 'Enter the email: it is used to invite them and to sign in.'));
    const caregiver = form.role === 'CAREGIVER';
    if (caregiver && !form.workFrom !== !form.workTo) return setStatus(t('Escriba las dos horas (llega y se va), o ninguna.', 'Enter both times (arrives and leaves), or neither.'));
    if (caregiver && form.workFrom && form.workTo && minutesOf(form.workTo) <= minutesOf(form.workFrom)) return setStatus(t('La hora en que se va debe ser después de la hora en que llega.', 'The leaving time must be after the arrival time.'));
    const fields = {
      displayName: form.displayName.trim(),
      role: form.role,
      relationship: form.relationship.trim() || null,
      email: form.email.trim().toLowerCase(),
      phoneE164: form.phoneE164.trim() || null,
      active: true,
      // El horario solo aplica a una cuidadora; sin días, viene todos los días.
      workDays: caregiver && form.workDays.length ? [...form.workDays].sort() : null,
      workFrom: caregiver && form.workFrom ? form.workFrom : null,
      workTo: caregiver && form.workTo ? form.workTo : null,
    };
    const before = items.find((m) => m.id === form.id);
    const res = form.id
      ? await client.models.CareMember.update({ id: form.id, ...fields })
      // CareMember no tiene elderId (es del círculo): solo el círculo y las listas de miembros.
      : await client.models.CareMember.create({ careCircleId: elder.careCircleId, familyMembers: elder.familyMembers, caregiverMembers: elder.caregiverMembers, ...fields });
    if (res.errors?.length) return setStatus(`${t('No se pudo guardar', 'Could not save')}: ${res.errors[0].message}`);
    // Si ya tenía acceso y cambió el rol o el correo, el acceso no cambia solo: hay que volver a invitar.
    const needsReinvite = before?.cognitoSub && (before.role !== fields.role || (before.email ?? '').toLowerCase() !== fields.email);
    setStatus(needsReinvite ? t('Guardado. Cambió el rol o el correo: oprima "Volver a invitar" para actualizar su acceso.', 'Saved. The role or email changed: press "Invite again" to update their access.') : t('Guardado.', 'Saved.'));
    setForm(null);
    void load();
  }

  async function toggle(m: Member) {
    if (m.active === false) {
      // Reactivar no devuelve el acceso por sí solo: hay que volver a invitar (así se confirma quién entra).
      const res = await client.models.CareMember.update({ id: m.id, active: true });
      if (res.errors?.length) return setStatus(`${t('No se pudo cambiar', 'Could not change it')}: ${res.errors[0].message}`);
      setStatus(t(`${m.displayName} vuelve a estar en el equipo. Para que pueda entrar a la app, oprima "Invitar por correo".`, `${m.displayName} is back on the team. To let them sign in, press "Invite by email".`));
      return void load();
    }
    if (m.cognitoSub && !window.confirm(t(`¿Desactivar a ${m.displayName}? Ya no podrá entrar a ver ni anotar nada de esta persona.`, `Deactivate ${m.displayName}? They will no longer be able to see or log anything for this person.`))) return;
    setBusy(m.id);
    const { data, errors } = await client.mutations.deactivateCareMember({ memberId: m.id });
    setBusy(null);
    if (errors?.length || !data) return setStatus(`${t('No se pudo desactivar', 'Could not deactivate')}: ${errors?.[0].message ?? 'error'}`);
    const r = (typeof data === 'string' ? JSON.parse(data) : data) as { hadAccess: boolean };
    setStatus(r.hadAccess ? t(`Listo: ${m.displayName} ya no tiene acceso a la app.`, `Done: ${m.displayName} no longer has access to the app.`) : t(`Listo: ${m.displayName} queda fuera del equipo activo.`, `Done: ${m.displayName} is no longer on the active team.`));
    notifyEldersChanged();
    void load();
  }

  async function invite(m: Member) {
    setBusy(m.id);
    setStatus(t(`Invitando a ${m.displayName}…`, `Inviting ${m.displayName}…`));
    const { data, errors } = await client.mutations.inviteCareMember({ memberId: m.id });
    setBusy(null);
    if (errors?.length || !data) return setStatus(`${t('No se pudo invitar', 'Could not send the invitation')}: ${errors?.[0].message ?? 'error'}`);
    const r = (typeof data === 'string' ? JSON.parse(data) : data) as InviteResult;
    const n = m.displayName;
    const msg: Record<InviteResult['status'], string> = {
      INVITED: t(`Listo: ${n} ya tiene cuenta. Le mandamos a ${r.email} un correo con su contraseña temporal.`, `Done: ${n} now has an account. We emailed a temporary password to ${r.email}.`),
      RESENT: t(`Le mandamos a ${r.email} una contraseña temporal nueva. La anterior ya no sirve.`, `We emailed a new temporary password to ${r.email}. The old one no longer works.`),
      GRANTED: t(`${n} ya tenía cuenta: ya puede ver a esta persona. Le avisamos a ${r.email}.`, `${n} already had an account and can now see this person. We let ${r.email} know.`),
      EMAIL_FAILED: t(`${n} ya tiene acceso, pero el correo no salió. Inténtelo de nuevo en un rato.`, `${n} has access, but the email could not be sent. Try again later.`),
    };
    setStatus(msg[r.status] ?? t('Invitación enviada.', 'Invitation sent.'));
    // Las listas de miembros de la persona cambiaron: lo que se registre desde aquí debe incluir a quien se invitó.
    notifyEldersChanged();
    void load();
  }

  return (
    <div className="team">
      {items.length === 0 && <p className="empty">{t('Todavía no hay miembros del equipo.', 'No team members yet.')}</p>}
      <ul className="team-list">
        {items.map((m) => (
          <li key={m.id} className={m.active === false ? 'med inactive' : 'med'}>
            <p className="dose-head">
              {m.displayName} {m.role && <span className="tag">{roleLabel(m.role)}</span>}
              {m.relationship && <span className="tag">{m.relationship}</span>}
            </p>
            {m.role === 'CAREGIVER' && (
              <p className="dose-state">
                {t('Horario', 'Schedule')}: {workDaysText({ name: m.displayName, workDays: m.workDays })}
                {hoursText({ name: m.displayName, workFrom: m.workFrom, workTo: m.workTo })}
              </p>
            )}
            <p className="dose-state">
              {m.email}
              {m.phoneE164 ? ` · ${m.phoneE164}` : ''}
              {m.active === false
                ? ` · ${t('inactivo, sin acceso', 'inactive, no access')}`
                : m.cognitoSub
                  ? ` · ${t('tiene acceso', 'has access')}${m.invitedAt ? ` (${t('invitación', 'invited')} ${when(m.invitedAt)})` : ''}`
                  : ` · ${t('sin invitar', 'not invited')}`}
            </p>
            <div className="dose-actions">
              {canEdit && (
                <>
                  <button type="button" className="btn" onClick={() => setForm({ displayName: m.displayName, role: m.role ?? 'FAMILY', relationship: m.relationship ?? '', email: m.email ?? '', phoneE164: m.phoneE164 ?? '', id: m.id, workDays: (m.workDays ?? []).filter((d): d is number => d !== null && d !== undefined), workFrom: m.workFrom ?? '', workTo: m.workTo ?? '' })}>
                    {t('Editar', 'Edit')}
                  </button>
                  <button type="button" className="btn" onClick={() => void toggle(m)}>
                    {m.active === false ? t('Reactivar', 'Reactivate') : t('Desactivar', 'Deactivate')}
                  </button>
                  {m.active !== false && m.email && (
                    <button type="button" className="btn" disabled={busy !== null} onClick={() => void invite(m)}>
                      {busy === m.id ? t('Invitando…', 'Inviting…') : m.cognitoSub ? t('Volver a invitar', 'Invite again') : t('Invitar por correo', 'Invite by email')}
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
          <form ref={formRef} onSubmit={save} aria-label={t('Miembro del equipo', 'Team member')}>
            <p>
              <label>{t('Nombre', 'Name')} <input required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} /></label>{' '}
              <label>
                {t('Rol', 'Role')}{' '}
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as 'FAMILY' | 'CAREGIVER' })}>
                  <option value="FAMILY">{t('Familia', 'Family')}</option>
                  <option value="CAREGIVER">{t('Cuidador/a', 'Caregiver')}</option>
                </select>
              </label>{' '}
              <label>{t('Parentesco', 'Relationship')} <input placeholder={t('hijo, hija, cuidadora…', 'son, daughter, caregiver…')} value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })} /></label>{' '}
              <label>{t('Correo', 'Email')} <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>{' '}
              <label>{t('Teléfono', 'Phone')} <input value={form.phoneE164} onChange={(e) => setForm({ ...form, phoneE164: e.target.value })} placeholder="+525512345678" /></label>
            </p>
            {form.role === 'CAREGIVER' && (
              <fieldset className="team-shift">
                <legend>{t('Horario de la cuidadora', 'Caregiver schedule')}</legend>
                <p className="cfg-hint">{t('Los días y horas en que viene. Sin días marcados, se supone que viene todos los días.', 'The days and hours they come. With no days checked, they are assumed to come every day.')}</p>
                <p>
                  {WEEK.map((w) => (
                    <label key={w.d} className="team-day">
                      <input
                        type="checkbox"
                        checked={form.workDays.includes(w.d)}
                        onChange={(e) => setForm({ ...form, workDays: e.target.checked ? [...form.workDays, w.d] : form.workDays.filter((x) => x !== w.d) })}
                      />{' '}
                      {lang === 'en' ? w.en : w.es}
                    </label>
                  ))}
                </p>
                <p>
                  <label>{t('Llega', 'Arrives')} <input type="time" value={form.workFrom} onChange={(e) => setForm({ ...form, workFrom: e.target.value })} /></label>{' '}
                  <label>{t('Se va', 'Leaves')} <input type="time" value={form.workTo} onChange={(e) => setForm({ ...form, workTo: e.target.value })} /></label>
                </p>
              </fieldset>
            )}
            <p>
              <button type="submit" className="btn">{t('Guardar miembro', 'Save member')}</button>{' '}
              <button type="button" className="btn btn-secondary" onClick={() => setForm(null)}>{t('Cancelar', 'Cancel')}</button>
            </p>
          </form>
        ) : null
      ) : canEdit ? (
        <p>
          <button type="button" className="btn" onClick={() => setForm(EMPTY)}>
            {t('Agregar miembro', 'Add member')}
          </button>
        </p>
      ) : null}

      <p className="team-note">
        {t(
          'Al invitar, la app crea la cuenta de la persona con su correo y le manda una contraseña temporal. Al entrar por primera vez elige su propia contraseña. La familia ve y edita todo; la cuidadora registra tomas y cuidados, pero no cambia medicinas ni el equipo.',
          'Inviting creates an account with their email and sends them a temporary password. On first sign-in they choose their own password. Family members see and edit everything; caregivers log doses and care, but cannot change medications or the team.',
        )}
      </p>
      <p role="status" aria-live="polite">{status}</p>
    </div>
  );
}
