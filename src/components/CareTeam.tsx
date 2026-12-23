import { useCallback, useEffect, useRef, useState } from 'react';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import Modal from './Modal';
import { friendlyError } from '../lib/friendlyError';
import { type ElderLite } from '../lib/types';
import { notifyEldersChanged } from '../lib/useElder';
import type { InviteResult } from '../../amplify/functions/invite-member/logic';
import { hoursText, workDaysText } from '../../amplify/functions/shared/coverage';
import { duplicateEmailMessage, findDuplicateEmail, MAX_ACTIVE_MEMBERS, MEMBER_LIMITS, normalizePhone, validateMember, type MemberErrors, type MemberField } from '../../amplify/functions/shared/member-validation';
import { useConfirm } from '../lib/confirm';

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
  verifiedAt?: string | null;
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
type Filter = 'all' | 'FAMILY' | 'CAREGIVER' | 'inactive';
const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function CareTeam({ elder, canEdit = true }: { elder: ElderLite; canEdit?: boolean }) {
  const client = getClient();
  const { t, lang } = useT();
  const ask = useConfirm();
  const [items, setItems] = useState<Member[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<MemberErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  // Resultado de la invitación, junto a la persona invitada (el aviso de arriba queda fuera de la vista en una lista larga).
  const [inviteNote, setInviteNote] = useState<{ id: string; kind: 'busy' | 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  const roleLabel = (r?: string | null) => (r === 'CAREGIVER' ? t('Cuidador/a', 'Caregiver') : t('Familia', 'Family'));
  const when = (iso: string) => new Date(iso).toLocaleString(lang === 'en' ? 'en-US' : 'es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const load = useCallback(async () => {
    const { data, errors } = await client.models.CareMember.listCareMemberByCareCircleId({ careCircleId: elder.careCircleId });
    if (errors?.length) return setStatus(`${t('No se pudo cargar el equipo', 'Could not load the team')}: ${friendlyError(errors[0].message, t)}`);
    setItems([...data].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.displayName.localeCompare(b.displayName)));
  }, [client, elder.careCircleId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeCount = items.filter((m) => m.active !== false).length;
  const full = activeCount >= MAX_ACTIVE_MEMBERS;
  const counts = {
    all: items.length,
    FAMILY: items.filter((m) => m.active !== false && m.role !== 'CAREGIVER').length,
    CAREGIVER: items.filter((m) => m.active !== false && m.role === 'CAREGIVER').length,
    inactive: items.filter((m) => m.active === false).length,
  };
  const shown = items.filter((m) => {
    if (filter === 'inactive' ? m.active !== false : filter !== 'all' && (m.active === false || (filter === 'CAREGIVER') !== (m.role === 'CAREGIVER'))) return false;
    const q = norm(query.trim());
    return !q || norm(`${m.displayName} ${m.relationship ?? ''} ${m.email ?? ''}`).includes(q);
  });

  const asInput = (f: Form) => ({ displayName: f.displayName, role: f.role, relationship: f.relationship, email: f.email, phoneE164: f.phoneE164, workFrom: f.role === 'CAREGIVER' ? f.workFrom : '', workTo: f.role === 'CAREGIVER' ? f.workTo : '' });
  const msg = (e?: { es: string; en: string }) => (e ? (lang === 'en' ? e.en : e.es) : '');
  /** Las reglas de siempre más: que ningún otro miembro del equipo use ese correo (el servidor lo vuelve a comprobar). */
  const validate = (f: Form): MemberErrors => {
    const found = validateMember(asInput(f));
    if (!found.email) {
      const dup = findDuplicateEmail(items, f.email, f.id);
      if (dup) found.email = duplicateEmailMessage(dup);
    }
    return found;
  };
  /** Revisa un solo campo al salir de él (y limpia su error cuando ya está bien). */
  function checkField(f: Form, field: MemberField) {
    const e = validate(f)[field];
    setErrors((prev) => {
      const next = { ...prev };
      if (e) next[field] = e;
      else delete next[field];
      return next;
    });
  }
  function openForm(f: Form) {
    setErrors({});
    setFormError('');
    setForm(f);
  }
  function closeForm() {
    if (saving) return;
    setForm(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form || saving) return;
    // Primero se valida aquí, antes de enviar nada: el servidor repite las mismas reglas.
    const found = validate(form);
    if (Object.keys(found).length) {
      setErrors(found);
      setFormError(t(`Revise ${Object.keys(found).length === 1 ? 'el campo marcado' : 'los campos marcados'} antes de guardar.`, `Please fix ${Object.keys(found).length === 1 ? 'the field marked' : 'the fields marked'} before saving.`));
      const first = (['displayName', 'relationship', 'email', 'phoneE164', 'workFrom', 'workTo'] as MemberField[]).find((k) => found[k]);
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setFormError('');
    const caregiver = form.role === 'CAREGIVER';
    const fields = {
      displayName: form.displayName.trim(),
      role: form.role,
      relationship: form.relationship.trim() || null,
      email: form.email.trim().toLowerCase(),
      phoneE164: normalizePhone(form.phoneE164) || null,
      active: true,
      // El horario solo aplica a una cuidadora; sin días, viene todos los días.
      workDays: caregiver && form.workDays.length ? [...form.workDays].sort() : null,
      workFrom: caregiver && form.workFrom ? form.workFrom : null,
      workTo: caregiver && form.workTo ? form.workTo : null,
    };
    const before = items.find((m) => m.id === form.id);
    setSaving(true);
    try {
      // Solo el administrador puede (lo comprueba el servidor). Las listas de miembros las copia el servidor del círculo.
      const res = await client.mutations.saveMember({ careCircleId: elder.careCircleId, memberId: form.id ?? null, fields: JSON.stringify(fields) });
      if (res.errors?.length) return setFormError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(res.errors[0].message, t)}`);
      // Si ya tenía acceso y cambió el rol o el correo, el acceso no cambia solo: hay que volver a invitar.
      const needsReinvite = before?.cognitoSub && (before.role !== fields.role || (before.email ?? '').toLowerCase() !== fields.email);
      setStatus(needsReinvite ? t('Guardado. Cambió el rol o el correo: oprima "Volver a invitar" para actualizar su acceso.', 'Saved. The role or email changed: press "Invite again" to update their access.') : t(`Guardado: ${fields.displayName}.`, `Saved: ${fields.displayName}.`));
      setForm(null);
      void load();
    } catch (err) {
      setFormError(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(err instanceof Error ? err.message : undefined, t)}`);
    } finally {
      setSaving(false);
    }
  }

  async function toggle(m: Member) {
    if (m.active === false) {
      // Reactivar no devuelve el acceso por sí solo: hay que volver a invitar (así se confirma quién entra).
      const res = await client.mutations.saveMember({ careCircleId: elder.careCircleId, memberId: m.id, fields: JSON.stringify({ active: true }) });
      if (res.errors?.length) return setStatus(`${t('No se pudo cambiar', 'Could not change it')}: ${friendlyError(res.errors[0].message, t)}`);
      setStatus(t(`${m.displayName} vuelve a estar en el equipo. Para que pueda entrar a la app, oprima "Invitar por correo".`, `${m.displayName} is back on the team. To let them sign in, press "Invite by email".`));
      return void load();
    }
    if (m.cognitoSub && !(await ask({ title: t(`¿Desactivar a ${m.displayName}?`, `Deactivate ${m.displayName}?`), body: t('Ya no podrá entrar a ver ni anotar nada de esta persona. Se puede reactivar después.', 'They will no longer be able to see or log anything for this person. You can reactivate them later.'), confirmLabel: t('Desactivar', 'Deactivate'), danger: true }))) return;
    setBusy(m.id);
    const { data, errors } = await client.mutations.deactivateCareMember({ memberId: m.id });
    setBusy(null);
    if (errors?.length || !data) return setStatus(`${t('No se pudo desactivar', 'Could not deactivate')}: ${friendlyError(errors?.[0].message, t)}`);
    const r = (typeof data === 'string' ? JSON.parse(data) : data) as { hadAccess: boolean };
    setStatus(r.hadAccess ? t(`Listo: ${m.displayName} ya no tiene acceso a la app.`, `Done: ${m.displayName} no longer has access to the app.`) : t(`Listo: ${m.displayName} queda fuera del equipo activo.`, `Done: ${m.displayName} is no longer on the active team.`));
    notifyEldersChanged();
    void load();
  }

  async function remove(m: Member) {
    if (!(await ask({
      title: t(`¿Borrar a ${m.displayName} para siempre?`, `Delete ${m.displayName} for good?`),
      body: (
        <>
          <p>{t('Se borran su ficha (nombre, correo, teléfono y horario) y sus avisos.', 'Their profile (name, email, phone and schedule) and notification settings are erased.')}</p>
          <p>{t('Lo que anotó queda en el historial, sin su nombre.', 'What they logged stays in the history, without their name.')}</p>
        </>
      ),
      confirmLabel: t('Borrar para siempre', 'Delete for good'),
      danger: true,
      irreversible: true,
    }))) return;
    setBusy(m.id);
    setStatus('');
    const { errors } = await client.mutations.removeCareMember({ memberId: m.id });
    setBusy(null);
    if (errors?.length) return setStatus(`${t('No se pudo borrar', 'Could not delete')}: ${friendlyError(errors[0].message, t)}`);
    setStatus(t(`${m.displayName} se borró del equipo.`, `${m.displayName} was deleted from the team.`));
    notifyEldersChanged();
    void load();
  }

  async function invite(m: Member) {
    setBusy(m.id);
    setStatus('');
    setInviteNote({ id: m.id, kind: 'busy', text: t(`Enviando la invitación a ${m.email}… puede tardar unos segundos.`, `Sending the invitation to ${m.email}… it can take a few seconds.`) });
    const { data, errors } = await client.mutations.inviteCareMember({ memberId: m.id });
    setBusy(null);
    if (errors?.length || !data) return setInviteNote({ id: m.id, kind: 'error', text: `${t('No se pudo invitar', 'Could not send the invitation')}: ${friendlyError(errors?.[0].message, t)}` });
    const r = (typeof data === 'string' ? JSON.parse(data) : data) as InviteResult;
    const n = m.displayName;
    const at = new Date().toLocaleTimeString(lang === 'en' ? 'en-US' : 'es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit' }).replace(/\.$/, '');
    const unverified = t('Aparecerá como «NO verificado» hasta que entre por primera vez con esa contraseña.', 'It will show as “NOT verified” until they sign in for the first time with that password.');
    const text: Record<InviteResult['status'], { kind: 'ok' | 'error'; text: string }> = {
      INVITED: { kind: 'ok', text: t(`Invitación enviada a ${r.email} a las ${at}. ${n} ya tiene cuenta y le llegó una contraseña temporal. ${unverified}`, `Invitation sent to ${r.email} at ${at}. ${n} now has an account and was emailed a temporary password. ${unverified}`) },
      RESENT: { kind: 'ok', text: t(`Invitación enviada otra vez a ${r.email} a las ${at}, con una contraseña temporal nueva (la anterior ya no sirve). ${unverified}`, `Invitation sent again to ${r.email} at ${at}, with a new temporary password (the old one no longer works). ${unverified}`) },
      GRANTED: { kind: 'ok', text: t(`${n} ya tenía cuenta: ya puede ver a esta persona. Le avisamos a ${r.email} a las ${at}.`, `${n} already had an account and can now see this person. We let ${r.email} know at ${at}.`) },
      EMAIL_FAILED: { kind: 'error', text: t(`${n} ya tiene acceso, pero el correo a ${r.email} no salió. Inténtelo de nuevo en un rato.`, `${n} has access, but the email to ${r.email} could not be sent. Try again later.`) },
    };
    setInviteNote({ id: m.id, ...(text[r.status] ?? { kind: 'ok', text: t('Invitación enviada.', 'Invitation sent.') }) });
    // Las listas de miembros de la persona cambiaron: lo que se registre desde aquí debe incluir a quien se invitó.
    notifyEldersChanged();
    void load();
  }

  /** Un campo con su etiqueta, su ayuda y su error (junto al campo, no al final). `*` = obligatorio. */
  const field = (name: MemberField, label: string, input: (p: { id: string; describedBy: string; invalid: boolean }) => React.ReactNode, opts: { required?: boolean; hint?: string } = {}) => {
    const id = `tm-${name}`;
    const err = msg(errors[name]);
    const describedBy = [opts.hint ? `${id}-hint` : '', err ? `${id}-err` : ''].filter(Boolean).join(' ');
    return (
      <div className={`field${err ? ' has-error' : ''}`}>
        <label htmlFor={id}>{label}{opts.required && <span className="req" aria-hidden="true"> *</span>}</label>
        {input({ id, describedBy, invalid: !!err })}
        {opts.hint && <p id={`${id}-hint`} className="field-hint">{opts.hint}</p>}
        {err && <p id={`${id}-err`} className="field-error" role="alert">{err}</p>}
      </div>
    );
  };

  const filters: { id: Filter; label: string }[] = [
    { id: 'all', label: t('Todos', 'All') },
    { id: 'FAMILY', label: t('Familia', 'Family') },
    { id: 'CAREGIVER', label: t('Cuidadoras', 'Caregivers') },
    { id: 'inactive', label: t('Inactivos', 'Inactive') },
  ];

  return (
    <div className="team">
      {status && <p className="team-status" role="status" aria-live="polite">{status}</p>}

      <div className="team-toolbar">
        <div className="chips" role="group" aria-label={t('Filtrar por tipo', 'Filter by type')}>
          {filters.map((f) => (
            <button key={f.id} type="button" className={`chip${filter === f.id ? ' on' : ''}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label} <span className="chip-n">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <label className="team-search">
          <span className="sr-only">{t('Buscar en el equipo', 'Search the team')}</span>
          <input type="search" value={query} placeholder={t('Buscar por nombre o correo', 'Search by name or email')} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {canEdit && (
          <button type="button" className="btn" disabled={full} onClick={() => openForm(EMPTY)}>
            {t('Agregar miembro', 'Add member')}
          </button>
        )}
      </div>
      <p className="cfg-hint">
        {t(`${activeCount} de ${MAX_ACTIVE_MEMBERS} miembros activos.`, `${activeCount} of ${MAX_ACTIVE_MEMBERS} active members.`)}
        {full && ` ${t('Desactive a alguien para agregar a otro.', 'Deactivate someone to add another.')}`}
      </p>

      {items.length === 0 && <p className="empty">{t('Todavía no hay miembros del equipo.', 'No team members yet.')}</p>}
      {items.length > 0 && shown.length === 0 && <p className="empty">{t('Nadie coincide con ese filtro o búsqueda.', 'Nobody matches that filter or search.')}</p>}
      <ul className="team-list">
        {shown.map((m) => (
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
              {m.active !== false && m.cognitoSub && (
                m.verifiedAt
                  ? <> <span className="tag tag-on" title={`${t('Entró a la app', 'Signed in')} ${when(m.verifiedAt)}`}>{t('Verificado', 'Verified')}</span></>
                  : <> <span className="tag tag-pending">{t('NO verificado', 'NOT verified')}</span></>
              )}
            </p>
            {m.active !== false && m.cognitoSub && !m.verifiedAt && (
              <p className="dose-state">{t('Todavía no ha entrado a la app con la contraseña del correo. Si no le llegó, pídale que revise «Spam» o vuelva a invitarla.', 'They have not signed in with the emailed password yet. If it did not arrive, ask them to check “Spam”, or invite again.')}</p>
            )}
            {inviteNote?.id === m.id && (
              <p className={`team-status${inviteNote.kind === 'error' ? ' is-error' : ''}`} role={inviteNote.kind === 'error' ? 'alert' : 'status'} aria-live={inviteNote.kind === 'error' ? 'assertive' : 'polite'}>
                {inviteNote.kind === 'busy' ? <span className="spin" aria-hidden="true" /> : inviteNote.kind === 'ok' ? '✓ ' : '⚠ '}{inviteNote.text}
              </p>
            )}
            <div className="dose-actions">
              {canEdit && (
                <>
                  <button type="button" className="btn" onClick={() => openForm({ displayName: m.displayName, role: m.role ?? 'FAMILY', relationship: m.relationship ?? '', email: m.email ?? '', phoneE164: m.phoneE164 ?? '', id: m.id, workDays: (m.workDays ?? []).filter((d): d is number => d !== null && d !== undefined), workFrom: m.workFrom ?? '', workTo: m.workTo ?? '' })}>
                    {t('Editar', 'Edit')}
                  </button>
                  <button type="button" className="btn" disabled={busy !== null || (m.active === false && full)} onClick={() => void toggle(m)}>
                    {m.active === false ? t('Reactivar', 'Reactivate') : t('Desactivar', 'Deactivate')}
                  </button>
                  {m.active === false && (
                    <button type="button" className="btn btn-danger" disabled={busy !== null} onClick={() => void remove(m)}>
                      {m.role === 'CAREGIVER' ? t('Borrar cuidador/a', 'Delete caregiver') : t('Borrar familiar', 'Delete family member')}
                    </button>
                  )}
                  {m.active !== false && m.email && (
                    <button type="button" className="btn" disabled={busy !== null} onClick={() => void invite(m)}>
                      {busy === m.id ? <><span className="spin" aria-hidden="true" /> {t('Invitando…', 'Inviting…')}</> : m.cognitoSub ? t('Volver a invitar', 'Invite again') : t('Invitar por correo', 'Invite by email')}
                    </button>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>

      <Modal open={!!form && canEdit} title={form?.id ? t('Editar miembro', 'Edit member') : t('Agregar miembro', 'Add member')} onClose={closeForm} busy={saving}>
        {form && (
          <form ref={formRef} onSubmit={save} noValidate aria-label={t('Miembro del equipo', 'Team member')} className="modal-form">
            <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            {field('displayName', t('Nombre', 'Name'), (p) => (
              <input id={p.id} name="displayName" value={form.displayName} maxLength={MEMBER_LIMITS.name} autoComplete="off" required aria-required="true" aria-invalid={p.invalid} aria-describedby={p.describedBy || undefined}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })} onBlur={() => checkField(form, 'displayName')} />
            ), { required: true, hint: t(`Solo letras. Hasta ${MEMBER_LIMITS.name} caracteres.`, `Letters only. Up to ${MEMBER_LIMITS.name} characters.`) })}
            <div className="field">
              <label htmlFor="tm-role">{t('Rol', 'Role')} <span className="req" aria-hidden="true">*</span></label>
              <select id="tm-role" value={form.role} onChange={(e) => { const role = e.target.value as 'FAMILY' | 'CAREGIVER'; setForm({ ...form, role }); setErrors((p) => ({ ...p, workFrom: undefined, workTo: undefined })); }}>
                <option value="FAMILY">{t('Familia', 'Family')}</option>
                <option value="CAREGIVER">{t('Cuidador/a', 'Caregiver')}</option>
              </select>
            </div>
            {field('relationship', t('Parentesco', 'Relationship'), (p) => (
              <input id={p.id} name="relationship" value={form.relationship} maxLength={MEMBER_LIMITS.relationship} autoComplete="off" placeholder={t('hijo, hija, cuidadora…', 'son, daughter, caregiver…')} aria-invalid={p.invalid} aria-describedby={p.describedBy || undefined}
                onChange={(e) => setForm({ ...form, relationship: e.target.value })} onBlur={() => checkField(form, 'relationship')} />
            ), { hint: t('Opcional.', 'Optional.') })}
            {field('email', t('Correo', 'Email'), (p) => (
              <input id={p.id} name="email" type="email" inputMode="email" value={form.email} maxLength={MEMBER_LIMITS.email} autoComplete="off" required aria-required="true" aria-invalid={p.invalid} aria-describedby={p.describedBy || undefined}
                onChange={(e) => setForm({ ...form, email: e.target.value })} onBlur={() => checkField(form, 'email')} />
            ), { required: true, hint: t('Con este correo se le invita y entra a la app.', 'They are invited with this email and sign in with it.') })}
            {field('phoneE164', t('Teléfono', 'Phone'), (p) => (
              <input id={p.id} name="phoneE164" type="tel" inputMode="tel" value={form.phoneE164} maxLength={24} autoComplete="off" placeholder="+525512345678" aria-invalid={p.invalid} aria-describedby={p.describedBy || undefined}
                onChange={(e) => setForm({ ...form, phoneE164: e.target.value })} onBlur={() => checkField(form, 'phoneE164')} />
            ), { hint: t('Opcional. Con + y el código del país; para los SMS de alerta.', 'Optional. With + and the country code; used for alert texts.') })}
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
                {field('workFrom', t('Llega', 'Arrives'), (p) => (
                  <input id={p.id} name="workFrom" type="time" value={form.workFrom} aria-invalid={p.invalid} aria-describedby={p.describedBy || undefined} onChange={(e) => setForm({ ...form, workFrom: e.target.value })} onBlur={() => checkField(form, 'workFrom')} />
                ))}
                {field('workTo', t('Se va', 'Leaves'), (p) => (
                  <input id={p.id} name="workTo" type="time" value={form.workTo} aria-invalid={p.invalid} aria-describedby={p.describedBy || undefined} onChange={(e) => setForm({ ...form, workTo: e.target.value })} onBlur={() => checkField(form, 'workTo')} />
                ))}
              </fieldset>
            )}
            <div className="modal-actions">
              <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
                {saving ? <><span className="spin" aria-hidden="true" /> {t('Guardando…', 'Saving…')}</> : t('Guardar miembro', 'Save member')}
              </button>
              <button type="button" className="btn btn-secondary" disabled={saving} onClick={closeForm}>{t('Cancelar', 'Cancel')}</button>
            </div>
          </form>
        )}
      </Modal>

      <p className="team-note">
        {t(
          'Al invitar, la app crea la cuenta de la persona con su correo y le manda una contraseña temporal. Al entrar por primera vez elige su propia contraseña. La familia ve todo; solo el administrador cambia el equipo y las medicinas; la cuidadora registra tomas y cuidados.',
          'Inviting creates an account with their email and sends them a temporary password. On first sign-in they choose their own password. Family members see everything; only the admin changes the team and medications; caregivers log doses and care.',
        )}
      </p>
    </div>
  );
}
