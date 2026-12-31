import { useEffect, useState } from 'react';
import { CONTACT_LIMITS, contactPhoneE164, validatePhoneContact, type ContactErrors, type ContactField } from '../../amplify/functions/shared/phone-contact-validation';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import { loadSipSettings, phoneEnabled, saveSipSettings, type SipSettings } from '../lib/phone';
import { validateSip, type SipErrors } from '../lib/phone/sipValidation';
import { type ElderLite } from '../lib/types';
import Field from './Field';
import FormStatus, { type Result } from './FormStatus';
import Modal from './Modal';
import SubmitButton from './SubmitButton';
import { useConfirm } from '../lib/confirm';

type Contact = { id: string; name: string; relationship?: string | null; phoneE164: string; allowlisted?: boolean | null };
type Form = { id?: string; name: string; relationship: string; phone: string };
const DEFAULT_SIP: SipSettings = { wssUrl: 'wss://pbx.casa.example:8089/ws', domain: 'pbx.casa.example', user: 'tablet', password: '' };

/**
 * Contactos del teléfono de la persona mayor, lista blanca y configuración de la tableta. Agregar, editar y configurar
 * se hacen en ventanas modales (regla de formularios, .kiro/steering/formularios.md); el servidor (savePhoneContact)
 * repite la validación.
 */
export default function PhoneContacts({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const { t, lang } = useT();
  const ask = useConfirm();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [allowOnly, setAllowOnly] = useState(elder.phoneAllowlistOnly === true);
  const [result, setResult] = useState<Result>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<ContactErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [sip, setSip] = useState<SipSettings | null>(null);
  const [sipErrors, setSipErrors] = useState<SipErrors>({});

  const load = () => client.models.PhoneContact.listPhoneContactByElderId({ elderId: elder.id }).then(({ data }) => setContacts(data));
  useEffect(() => {
    void load();
    setAllowOnly(elder.phoneAllowlistOnly === true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elder.id]);

  const msg = (e?: { es: string; en: string }) => (e ? (lang === 'en' ? e.en : e.es) : undefined);
  const fail = (m: string | undefined) => `${t('No se pudo guardar', 'Could not save')}: ${friendlyError(m, t)}`;

  const openForm = (c?: Contact) => {
    setErrors({});
    setFormError('');
    setResult(null);
    setForm(c ? { id: c.id, name: c.name, relationship: c.relationship ?? '', phone: c.phoneE164 } : { name: '', relationship: '', phone: '' });
  };
  const checkField = (f: Form, field: ContactField) => setErrors((prev) => ({ ...prev, [field]: validatePhoneContact(f)[field] }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form || saving) return;
    // Primero se valida aquí, antes de enviar: el servidor repite las mismas reglas.
    const found = validatePhoneContact(form);
    const keys = Object.keys(found) as ContactField[];
    if (keys.length) {
      setErrors(found);
      setFormError(t(`Revise ${keys.length === 1 ? 'el campo marcado' : 'los campos marcados'} antes de guardar.`, `Please fix ${keys.length === 1 ? 'the field marked' : 'the fields marked'} before saving.`));
      const first = (['name', 'relationship', 'phone'] as ContactField[]).find((k) => found[k]);
      document.getElementById(`f-contact-${first}`)?.focus();
      return;
    }
    const phoneE164 = contactPhoneE164(form.phone);
    if (contacts.some((c) => c.phoneE164 === phoneE164 && c.id !== form.id)) {
      setErrors({ phone: { es: 'Ese número ya está en la lista.', en: 'That number is already on the list.' } });
      setFormError(t('Revise el campo marcado antes de guardar.', 'Please fix the field marked before saving.'));
      document.getElementById('f-contact-phone')?.focus();
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const fields = { name: form.name.trim(), relationship: form.relationship.trim() || null, phone: form.phone.trim() };
      const res = await client.mutations.savePhoneContact({ elderId: elder.id, contactId: form.id ?? null, fields: JSON.stringify(fields) });
      if (res.errors?.length) return setFormError(fail(res.errors[0].message));
      setResult({ kind: 'ok', text: t(`Guardado: ${fields.name}, ${phoneE164}.`, `Saved: ${fields.name}, ${phoneE164}.`) });
      setForm(null);
      void load();
    } catch (err) {
      setFormError(fail(err instanceof Error ? err.message : undefined));
    } finally {
      setSaving(false);
    }
  }

  async function toggleAllow(c: Contact) {
    const next = !(c.allowlisted ?? true);
    const res = await client.mutations.savePhoneContact({ elderId: elder.id, contactId: c.id, fields: JSON.stringify({ allowlisted: next }) });
    if (res.errors?.length) return setResult({ kind: 'error', text: fail(res.errors[0].message) });
    setResult({ kind: 'ok', text: next ? t(`${c.name} está en la lista blanca.`, `${c.name} is on the allowlist.`) : t(`${c.name} salió de la lista blanca.`, `${c.name} is off the allowlist.`) });
    void load();
  }

  async function remove(c: Contact) {
    if (!(await ask({ title: t(`¿Quitar a ${c.name} de los contactos?`, `Remove ${c.name} from the contacts?`), confirmLabel: t('Quitar', 'Remove'), danger: true }))) return;
    const { errors: errs } = await client.models.PhoneContact.delete({ id: c.id });
    if (errs?.length) return setResult({ kind: 'error', text: `${t('No se pudo quitar', 'Could not remove')}: ${friendlyError(errs[0].message, t)}` });
    setResult({ kind: 'ok', text: t(`${c.name} ya no está en los contactos.`, `${c.name} is no longer in the contacts.`) });
    void load();
  }

  async function setAllowlistOnly(v: boolean) {
    const before = allowOnly;
    setAllowOnly(v);
    const res = await client.mutations.saveElder({ elderId: elder.id, fields: JSON.stringify({ phoneAllowlistOnly: v }) });
    if (res.errors?.length) {
      setAllowOnly(before);
      return setResult({ kind: 'error', text: fail(res.errors[0].message) });
    }
    setResult({ kind: 'ok', text: v ? t('Solo suena la tableta para la lista blanca.', 'The tablet now rings only for the allowlist.') : t('La tableta suena para cualquier contacto.', 'The tablet now rings for any contact.') });
  }

  function saveSip(e: React.FormEvent) {
    e.preventDefault();
    if (!sip) return;
    const found = validateSip(sip);
    const keys = Object.keys(found) as (keyof SipSettings)[];
    if (keys.length) {
      setSipErrors(found);
      document.getElementById(`f-sip-${keys[0]}`)?.focus();
      return;
    }
    saveSipSettings({ ...sip, wssUrl: sip.wssUrl.trim(), domain: sip.domain.trim(), user: sip.user.trim() });
    setSip(null);
    setResult({ kind: 'ok', text: t('Guardado en esta tableta.', 'Saved on this tablet.') });
  }

  const sipLabels: Record<keyof SipSettings, string> = { wssUrl: t('Servidor (wss://)', 'Server (wss://)'), domain: t('Dominio', 'Domain'), user: t('Usuario', 'User'), password: t('Contraseña', 'Password') };

  return (
    <div>
      {!phoneEnabled && (
        <p className="phone-note" role="note">
          {t(
            'Las llamadas todavía no están disponibles. Contestar el teléfono con la voz en la tableta es un prototipo que aún no se ha probado con una línea real. Puede ir guardando desde ahora a las personas que podrán llamarle: quedarán listas cuando se active.',
            'Calls are not available yet. Answering the phone by voice on the tablet is a prototype that has not been tested on a real line. You can save the people who will be able to call her from now on: they will be ready when it is turned on.',
          )}
        </p>
      )}
      <FormStatus result={result} />
      {contacts.length === 0 && <p className="empty">{t('Todavía no hay contactos.', 'No contacts yet.')}</p>}
      <ul>
        {contacts.map((c) => (
          <li key={c.id}>
            {c.name}{c.relationship ? ` (${c.relationship})` : ''}, {c.phoneE164}{' '}
            <label>
              <input type="checkbox" checked={c.allowlisted ?? true} onChange={() => void toggleAllow(c)} /> {t('Lista blanca', 'Allowlist')}
            </label>{' '}
            <button type="button" className="btn btn-secondary" onClick={() => openForm(c)}>{t('Editar', 'Edit')}</button>{' '}
            <button type="button" className="btn btn-secondary" onClick={() => void remove(c)}>{t('Quitar', 'Remove')}</button>
          </li>
        ))}
      </ul>
      <p><button type="button" className="btn" onClick={() => openForm()}>{t('Agregar contacto', 'Add contact')}</button></p>
      <p>
        <label>
          <input type="checkbox" checked={allowOnly} onChange={(e) => void setAllowlistOnly(e.target.checked)} /> {t('Solo dejar sonar la tableta para contactos de la lista blanca (los demás se desvían al teléfono normal o al buzón)', 'Only ring the tablet for contacts on the allowlist (others go to the regular phone or voicemail)')}
        </label>
      </p>
      <p>
        <button type="button" className="btn btn-secondary" onClick={() => { setSipErrors({}); setSip(loadSipSettings() ?? DEFAULT_SIP); }}>{t('Configurar esta tableta como teléfono', 'Set up this tablet as a phone')}</button>
      </p>

      <Modal open={!!form} title={form?.id ? t(`Editar ${form.name}`, `Edit ${form.name}`) : t('Nuevo contacto', 'New contact')} onClose={() => !saving && setForm(null)} busy={saving}>
        {form && (
          <form onSubmit={(e) => void save(e)} noValidate className="modal-form" aria-label={t('Contacto', 'Contact')}>
            <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <Field name="contact-name" label={t('Nombre', 'Name')} required error={msg(errors.name)} hint={t(`Hasta ${CONTACT_LIMITS.name} caracteres.`, `Up to ${CONTACT_LIMITS.name} characters.`)}>
              {(p) => <input {...p} name="name" value={form.name} maxLength={CONTACT_LIMITS.name} autoComplete="off" onChange={(e) => setForm({ ...form, name: e.target.value })} onBlur={() => checkField(form, 'name')} />}
            </Field>
            <Field name="contact-relationship" label={t('Parentesco', 'Relationship')} error={msg(errors.relationship)} hint={t('Opcional. Por ejemplo hijo o vecina.', 'Optional. For example son or neighbor.')}>
              {(p) => <input {...p} name="relationship" value={form.relationship} maxLength={CONTACT_LIMITS.relationship} autoComplete="off" placeholder={t('hijo', 'son')} onChange={(e) => setForm({ ...form, relationship: e.target.value })} onBlur={() => checkField(form, 'relationship')} />}
            </Field>
            <Field name="contact-phone" label={t('Teléfono', 'Phone')} required error={msg(errors.phone)} hint={t('10 dígitos (55 1234 5678) o con + y el código del país.', '10 digits (55 1234 5678) or with + and the country code.')}>
              {(p) => <input {...p} name="phone" type="tel" inputMode="tel" value={form.phone} maxLength={20} autoComplete="off" placeholder="55 1234 5678" onChange={(e) => setForm({ ...form, phone: e.target.value })} onBlur={() => checkField(form, 'phone')} />}
            </Field>
            <div className="modal-actions">
              <SubmitButton busy={saving}>{t('Guardar', 'Save')}</SubmitButton>
              <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setForm(null)}>{t('Cancelar', 'Cancel')}</button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={!!sip} title={t('Esta tableta como teléfono', 'This tablet as a phone')} onClose={() => setSip(null)}>
        {sip && (
          <form onSubmit={saveSip} noValidate className="modal-form" aria-label={t('Teléfono de la tableta', 'Tablet phone')}>
            <p className="cfg-hint">{t('Se guarda solo en este navegador. Ver docs/TELEPHONY.md.', 'Saved only in this browser. See docs/TELEPHONY.md.')}</p>
            {Object.keys(sipErrors).length > 0 && <p className="form-error" role="alert">{t('Revise los campos marcados antes de guardar.', 'Please fix the fields marked before saving.')}</p>}
            {(['wssUrl', 'domain', 'user', 'password'] as const).map((k) => (
              <Field key={k} name={`sip-${k}`} label={sipLabels[k]} required error={msg(sipErrors[k])}>
                {(p) => <input {...p} name={k} type={k === 'password' ? 'password' : 'text'} value={sip[k]} autoComplete="off" onChange={(e) => { setSip({ ...sip, [k]: e.target.value }); setSipErrors((prev) => ({ ...prev, [k]: undefined })); }} />}
              </Field>
            ))}
            <div className="modal-actions">
              <SubmitButton busy={false}>{t('Guardar en esta tableta', 'Save on this tablet')}</SubmitButton>
              <button type="button" className="btn btn-secondary" onClick={() => setSip(null)}>{t('Cancelar', 'Cancel')}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
