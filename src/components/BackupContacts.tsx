import { useCallback, useEffect, useState } from 'react';
import { isE164 } from '../../amplify/functions/shared/notify';
import { websiteUrl } from '../../amplify/functions/shared/coverage';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { useFocusOnOpen } from '../lib/useFocusOnOpen';
import { type ElderLite } from '../lib/types';

type Backup = { id: string; name: string; kind?: 'AGENCIA' | 'PERSONA' | null; phoneE164?: string | null; email?: string | null; website?: string | null; notes?: string | null; active?: boolean | null };
type Form = { id?: string; name: string; kind: 'AGENCIA' | 'PERSONA'; phoneE164: string; email: string; website: string; notes: string };
const EMPTY: Form = { name: '', kind: 'AGENCIA', phoneE164: '', email: '', website: '', notes: '' };

/**
 * Configuración › Respaldo: agencias de cuidadoras y suplentes de confianza. De aquí sale la lista de "Pedir reemplazo"
 * (Familia › Cuidadora y respaldo). Las elige la familia; la app no recomienda agencias.
 */
export default function BackupContacts({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t } = useT();
  const [items, setItems] = useState<Backup[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [status, setStatus] = useState('');
  const [version, setVersion] = useState(0);
  const formRef = useFocusOnOpen<HTMLFormElement>(form ? (form.id ?? 'nuevo') : null);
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

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form || !form.name.trim()) return setStatus(t('Escriba el nombre.', 'Enter the name.'));
    const phone = form.phoneE164.replace(/[\s-]/g, '');
    if (phone && !isE164(phone)) return setStatus(t('El teléfono va con código de país, por ejemplo +525512345678.', 'The phone needs the country code, e.g. +525512345678.'));
    if (!phone && !form.email.trim()) return setStatus(t('Escriba un teléfono o un correo.', 'Enter a phone or an email.'));
    const website = websiteUrl(form.website);
    if (form.website.trim() && !website) return setStatus(t('Revise el sitio web, por ejemplo cuidarte.mx o https://cuidarte.mx.', 'Check the website, e.g. cuidarte.mx or https://cuidarte.mx.'));
    const fields = { name: form.name.trim(), kind: form.kind, phoneE164: phone || null, email: form.email.trim() || null, website, notes: form.notes.trim() || null, active: true };
    const res = form.id
      ? await client.models.BackupContact.update({ id: form.id, ...fields })
      : await client.models.BackupContact.create({ careCircleId: elder.careCircleId, familyMembers: elder.familyMembers, caregiverMembers: elder.caregiverMembers, ...fields });
    if (res.errors?.length) return setStatus(`${t('No se pudo guardar', 'Could not save')}: ${res.errors[0].message}`);
    setStatus(t('Guardado.', 'Saved.'));
    setForm(null);
    reload();
  }

  async function toggle(b: Backup) {
    const { errors } = await client.models.BackupContact.update({ id: b.id, active: b.active === false });
    if (errors?.length) return setStatus(errors[0].message);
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
              <button type="button" className="btn" onClick={() => setForm({ id: b.id, name: b.name, kind: b.kind ?? 'AGENCIA', phoneE164: b.phoneE164 ?? '', email: b.email ?? '', website: b.website ?? '', notes: b.notes ?? '' })}>{t('Editar', 'Edit')}</button>
              <button type="button" className="btn" onClick={() => void toggle(b)}>{b.active === false ? t('Reactivar', 'Reactivate') : t('Desactivar', 'Deactivate')}</button>
            </div>
          </li>
        ))}
      </ul>
      {form ? (
        <form ref={formRef} onSubmit={save} aria-label={t('Agencia o suplente', 'Agency or backup caregiver')}>
          <p>
            <label>{t('Nombre', 'Name')} <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('Agencia Cuidarte, Doña Mary…', 'Agency name, person…')} /></label>{' '}
            <label>
              {t('Tipo', 'Type')}{' '}
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Form['kind'] })}>
                <option value="AGENCIA">{t('Agencia', 'Agency')}</option>
                <option value="PERSONA">{t('Suplente (persona)', 'Backup caregiver (person)')}</option>
              </select>
            </label>{' '}
            <label>{t('Teléfono / WhatsApp', 'Phone / WhatsApp')} <input value={form.phoneE164} onChange={(e) => setForm({ ...form, phoneE164: e.target.value })} placeholder="+525512345678" /></label>{' '}
            <label>{t('Correo', 'Email')} <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>{' '}
            <label>{t('Sitio web', 'Website')} <input inputMode="url" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} placeholder="cuidarte.mx" /></label>{' '}
            <label>{t('Notas', 'Notes')} <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder={t('Cobra por día, avisar con 24 h…', 'Daily rate, needs 24 h notice…')} /></label>
          </p>
          <p>
            <button type="submit" className="btn">{t('Guardar', 'Save')}</button>{' '}
            <button type="button" className="btn btn-secondary" onClick={() => setForm(null)}>{t('Cancelar', 'Cancel')}</button>
          </p>
        </form>
      ) : (
        <p><button type="button" className="btn" onClick={() => setForm(EMPTY)}>{t('Agregar agencia o suplente', 'Add agency or backup caregiver')}</button></p>
      )}
      <p role="status" aria-live="polite">{status}</p>
    </div>
  );
}
