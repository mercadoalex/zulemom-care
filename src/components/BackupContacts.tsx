import { useCallback, useEffect, useState } from 'react';
import { BACKUP_LIMITS, validateBackup, type BackupErrors, type BackupField } from '../../amplify/functions/shared/backup-validation';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { type ElderLite } from '../lib/types';
import Field from './Field';
import FormStatus, { type Result } from './FormStatus';
import Modal from './Modal';
import SubmitButton from './SubmitButton';

type Backup = { id: string; name: string; kind?: 'AGENCIA' | 'PERSONA' | null; phoneE164?: string | null; email?: string | null; website?: string | null; notes?: string | null; active?: boolean | null };
type Form = { id?: string; name: string; kind: 'AGENCIA' | 'PERSONA'; phoneE164: string; email: string; website: string; notes: string };
const EMPTY: Form = { name: '', kind: 'AGENCIA', phoneE164: '', email: '', website: '', notes: '' };

/**
 * Configuración › Respaldo: agencias de cuidadoras y suplentes de confianza. De aquí sale la lista de "Pedir reemplazo"
 * (Familia › Cuidadora y respaldo). Las elige la familia; la app no recomienda agencias.
 */
export default function BackupContacts({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t, lang } = useT();
  const [items, setItems] = useState<Backup[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [result, setResult] = useState<Result>(null);
  const [errors, setErrors] = useState<BackupErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    client.models.BackupContact.listBackupContactByCareCircleId({ careCircleId: elder.careCircleId }).then(({ data }) => {
      if (alive) setItems([...(data as Backup[])].sort((a, b) => Number(b.active !== false) - Number(a.active !== false) || a.name.localeCompare(b.name)));
    });
    return () => {
      alive = false;
    };
  }, [client, elder.careCircleId, version]);

  const msg = (e?: { es: string; en: string }) => (e ? (lang === 'en' ? e.en : e.es) : undefined);
  const fail = (m: string | undefined) => `${t('No se pudo guardar', 'Could not save')}: ${friendlyError(m, t)}`;
  const asInput = (f: Form) => ({ name: f.name, kind: f.kind, phone: f.phoneE164, email: f.email, website: f.website, notes: f.notes });
  const openForm = (f: Form) => {
    setErrors({});
    setFormError('');
    setResult(null);
    setForm(f);
  };
  const checkField = (f: Form, field: BackupField) => setErrors((prev) => ({ ...prev, [field]: validateBackup(asInput(f))[field] }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form || saving) return;
    // Primero se valida aquí, antes de enviar: el servidor repite las mismas reglas.
    const found = validateBackup(asInput(form));
    const keys = Object.keys(found) as BackupField[];
    if (keys.length) {
      setErrors(found);
      setFormError(t(`Revise ${keys.length === 1 ? 'el campo marcado' : 'los campos marcados'} antes de guardar.`, `Please fix ${keys.length === 1 ? 'the field marked' : 'the fields marked'} before saving.`));
      const first = (['name', 'kind', 'phone', 'email', 'website', 'notes'] as BackupField[]).find((k) => found[k]);
      document.getElementById(`f-backup-${first}`)?.focus();
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const fields = { name: form.name.trim(), kind: form.kind, phone: form.phoneE164.trim(), email: form.email.trim(), website: form.website.trim(), notes: form.notes.trim(), active: true };
      const res = await client.mutations.saveBackupContact({ careCircleId: elder.careCircleId, backupId: form.id ?? null, fields: JSON.stringify(fields) });
      if (res.errors?.length) return setFormError(fail(res.errors[0].message));
      setResult({ kind: 'ok', text: t(`Guardado: ${fields.name}.`, `Saved: ${fields.name}.`) });
      setForm(null);
      reload();
    } catch (err) {
      setFormError(fail(err instanceof Error ? err.message : undefined));
    } finally {
      setSaving(false);
    }
  }

  async function toggle(b: Backup) {
    const res = await client.mutations.saveBackupContact({ careCircleId: elder.careCircleId, backupId: b.id, fields: JSON.stringify({ active: b.active === false }) });
    if (res.errors?.length) return setResult({ kind: 'error', text: fail(res.errors[0].message) });
    setResult({ kind: 'ok', text: b.active === false ? t(`${b.name} está activo otra vez.`, `${b.name} is active again.`) : t(`${b.name} quedó inactivo.`, `${b.name} is now inactive.`) });
    reload();
  }

  return (
    <div className="team">
      <p className="cfg-intro">
        {t(
          'Agencias de cuidadoras o personas de confianza que pueden cubrir cuando la cuidadora descansa o falta. Aparecen en "Pedir reemplazo", con WhatsApp, llamada o correo.',
          'Caregiver agencies or trusted people who can cover when the caregiver is off or absent. They appear in "Request a replacement", with WhatsApp, call or email.',
        )}
      </p>
      {items.length === 0 && <p className="empty">{t('Todavía no hay agencias ni suplentes.', 'No agencies or backup caregivers yet.')}</p>}
      <ul className="team-list">
        {items.map((b) => (
          <li key={b.id} className={b.active === false ? 'med inactive' : 'med'}>
            <p className="dose-head">{b.name} <span className="tag">{b.kind === 'PERSONA' ? t('Suplente', 'Backup caregiver') : t('Agencia', 'Agency')}</span></p>
            <p className="dose-state">{[b.phoneE164, b.email].filter(Boolean).join(' · ')}{b.active === false ? ` · ${t('inactivo', 'inactive')}` : ''}</p>
            {b.website && <p className="dose-state"><a href={b.website} target="_blank" rel="noopener noreferrer">{b.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a></p>}
            {b.notes && <p className="dose-state">{b.notes}</p>}
            <div className="dose-actions">
              <button type="button" className="btn" onClick={() => openForm({ id: b.id, name: b.name, kind: b.kind ?? 'AGENCIA', phoneE164: b.phoneE164 ?? '', email: b.email ?? '', website: b.website ?? '', notes: b.notes ?? '' })}>{t('Editar', 'Edit')}</button>
              <button type="button" className="btn" onClick={() => void toggle(b)}>{b.active === false ? t('Reactivar', 'Reactivate') : t('Desactivar', 'Deactivate')}</button>
            </div>
          </li>
        ))}
      </ul>
      <p><button type="button" className="btn" onClick={() => openForm(EMPTY)}>{t('Agregar agencia o suplente', 'Add agency or backup caregiver')}</button></p>
      <FormStatus result={result} />
      <Modal open={!!form} title={form?.id ? t(`Editar ${form.name}`, `Edit ${form.name}`) : t('Nueva agencia o suplente', 'New agency or backup caregiver')} onClose={() => !saving && setForm(null)} busy={saving}>
        {form && (
          <form onSubmit={(e) => void save(e)} noValidate className="modal-form" aria-label={t('Agencia o suplente', 'Agency or backup caregiver')}>
            <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio. Además del nombre, escriba un teléfono o un correo.', 'Required. Besides the name, enter a phone or an email.')}</p>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <Field name="backup-name" label={t('Nombre', 'Name')} required error={msg(errors.name)} hint={t(`Hasta ${BACKUP_LIMITS.name} caracteres.`, `Up to ${BACKUP_LIMITS.name} characters.`)}>
              {(p) => <input {...p} name="name" value={form.name} maxLength={BACKUP_LIMITS.name} autoComplete="off" placeholder={t('Agencia Cuidarte, Doña Mary…', 'Agency name, person…')} onChange={(e) => setForm({ ...form, name: e.target.value })} onBlur={() => checkField(form, 'name')} />}
            </Field>
            <Field name="backup-kind" label={t('Tipo', 'Type')} required error={msg(errors.kind)}>
              {(p) => (
                <select {...p} name="kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Form['kind'] })}>
                  <option value="AGENCIA">{t('Agencia', 'Agency')}</option>
                  <option value="PERSONA">{t('Suplente (persona)', 'Backup caregiver (person)')}</option>
                </select>
              )}
            </Field>
            <Field name="backup-phone" label={t('Teléfono / WhatsApp', 'Phone / WhatsApp')} error={msg(errors.phone)} hint={t('10 dígitos (55 1234 5678) o con + y el código del país.', '10 digits (55 1234 5678) or with + and the country code.')}>
              {(p) => <input {...p} name="phone" type="tel" inputMode="tel" value={form.phoneE164} maxLength={20} autoComplete="off" placeholder="55 1234 5678" onChange={(e) => setForm({ ...form, phoneE164: e.target.value })} onBlur={() => checkField(form, 'phone')} />}
            </Field>
            <Field name="backup-email" label={t('Correo', 'Email')} error={msg(errors.email)} hint={t('Uno solo.', 'Just one.')}>
              {(p) => <input {...p} name="email" type="email" value={form.email} maxLength={BACKUP_LIMITS.email} autoComplete="off" onChange={(e) => setForm({ ...form, email: e.target.value })} onBlur={() => checkField(form, 'email')} />}
            </Field>
            <Field name="backup-website" label={t('Sitio web', 'Website')} error={msg(errors.website)} hint={t('Opcional. Por ejemplo cuidarte.mx.', 'Optional. For example cuidarte.mx.')}>
              {(p) => <input {...p} name="website" inputMode="url" value={form.website} maxLength={BACKUP_LIMITS.website} autoComplete="off" placeholder="cuidarte.mx" onChange={(e) => setForm({ ...form, website: e.target.value })} onBlur={() => checkField(form, 'website')} />}
            </Field>
            <Field name="backup-notes" label={t('Notas', 'Notes')} error={msg(errors.notes)} hint={t(`Opcional. Hasta ${BACKUP_LIMITS.notes} caracteres.`, `Optional. Up to ${BACKUP_LIMITS.notes} characters.`)}>
              {(p) => <input {...p} name="notes" value={form.notes} maxLength={BACKUP_LIMITS.notes} autoComplete="off" placeholder={t('Cobra por día, avisar con 24 h…', 'Daily rate, needs 24 h notice…')} onChange={(e) => setForm({ ...form, notes: e.target.value })} onBlur={() => checkField(form, 'notes')} />}
            </Field>
            <div className="modal-actions">
              <SubmitButton busy={saving}>{t('Guardar', 'Save')}</SubmitButton>
              <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setForm(null)}>{t('Cancelar', 'Cancel')}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
