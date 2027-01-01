import { useState } from 'react';
import type { MemorialView } from '../../amplify/functions/media-url/memorial';
import { MEMORIAL_LIMITS, validateMemorialEdit, type MemorialErrors } from '../../amplify/functions/shared/memorial-validation';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useConfirm } from '../lib/confirm';
import { useT } from '../lib/i18n';
import Field from './Field';
import Modal from './Modal';
import SubmitButton from './SubmitButton';

/**
 * Corregir un memorial ya creado (solo el administrador): nombre, años, fecha, mensaje, qué fotos se quedan y cuál es la
 * principal. El enlace, los mensajes y las velas no cambian. Para subir una foto nueva hace falta otra entrega.
 */
export default function EditMemorial({ view, onClose, onSaved }: { view: MemorialView; onClose: () => void; onSaved: () => void }) {
  const { t, lang } = useT();
  const client = getClient();
  const ask = useConfirm();
  const [name, setName] = useState(view.name);
  const [fullName, setFullName] = useState(view.fullName ?? '');
  const [birthYear, setBirthYear] = useState(view.birthYear ? String(view.birthYear) : '');
  const [deathDate, setDeathDate] = useState(view.deathDate ?? '');
  const [message, setMessage] = useState(view.message ?? '');
  // Todas las fotos del memorial, con la principal al frente. Las claves y las URLs firmadas vienen en el mismo orden.
  const all = [
    ...(view.profilePhotoKey && view.profilePhotoUrl ? [{ key: view.profilePhotoKey, url: view.profilePhotoUrl }] : []),
    ...(view.photoKeys ?? []).map((key, i) => ({ key, url: view.photoUrls[i] })),
  ];
  const [keep, setKeep] = useState<string[]>(all.map((p) => p.key));
  const [profile, setProfile] = useState<string>(view.profilePhotoKey ?? '');
  const [errors, setErrors] = useState<MemorialErrors>({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);
  const msg = (e?: { es: string; en: string }) => (e ? (lang === 'en' ? e.en : e.es) : '');

  const toggle = (key: string) => {
    const on = keep.includes(key);
    setKeep(on ? keep.filter((k) => k !== key) : [...keep, key]);
    if (on && profile === key) setProfile('');
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const found = validateMemorialEdit({ name, fullName, birthYear: birthYear.trim(), deathDate, message, photoCount: keep.filter((k) => k !== profile).length });
    setErrors(found);
    const first = (['name', 'fullName', 'birthYear', 'deathDate', 'message', 'photos'] as const).find((f) => found[f]);
    if (first) return document.getElementById(`f-${first === 'photos' ? 'photos' : first}`)?.focus();
    // Quitar fotos borra su copia: después de la baja es la única que existe.
    const removed = all.length - keep.length;
    if (removed > 0 && !(await ask({
      title: removed === 1 ? t('¿Quitar 1 foto del memorial?', 'Remove 1 photo from the memorial?') : t(`¿Quitar ${removed} fotos del memorial?`, `Remove ${removed} photos from the memorial?`),
      body: t('Se borran para siempre. Si la persona ya se dio de baja, estas copias son las únicas que hay en Zulemom.', 'They are deleted for good. If the person was already removed, these copies are the only ones in Zulemom.'),
      confirmLabel: t('Quitar y guardar', 'Remove and save'),
      danger: true,
      irreversible: true,
    }))) return;
    setFailure('');
    setSaving(true);
    try {
      const res = await client.mutations.editMemorial({
        memorialId: view.id,
        name: name.trim(),
        fullName: fullName.trim() || null,
        birthYear: birthYear.trim() ? Number(birthYear) : null,
        deathDate: deathDate || null,
        message: message.trim() || null,
        keepKeys: keep,
        profileKey: profile || null,
      });
      if (res.errors?.length) return setFailure(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(res.errors[0].message, t)}`);
      onSaved();
    } catch (x) {
      setFailure(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(x instanceof Error ? x.message : undefined, t)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={t(`Editar el memorial de ${view.name}`, `Edit the memorial for ${view.name}`)} onClose={() => !saving && onClose()} busy={saving}>
      <form onSubmit={(e) => void submit(e)} noValidate className="modal-form" aria-label={t('Editar memorial', 'Edit memorial')}>
        <p className="cfg-hint">{t('El enlace que ya compartió sigue funcionando. Los mensajes y las velas no cambian.', 'The link you already shared keeps working. Messages and candles do not change.')}</p>
        <Field name="name" label={t('Nombre', 'Name')} required error={msg(errors.name)}>
          {(p) => <input {...p} type="text" name="name" maxLength={MEMORIAL_LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field name="fullName" label={t('Nombre completo', 'Full name')} error={msg(errors.fullName)} hint={t('Opcional.', 'Optional.')}>
          {(p) => <input {...p} type="text" name="fullName" maxLength={MEMORIAL_LIMITS.fullName} value={fullName} onChange={(e) => setFullName(e.target.value)} />}
        </Field>
        <Field name="birthYear" label={t('Año de nacimiento', 'Year of birth')} error={msg(errors.birthYear)} hint={t('Opcional.', 'Optional.')}>
          {(p) => <input {...p} type="text" inputMode="numeric" name="birthYear" maxLength={4} value={birthYear} onChange={(e) => setBirthYear(e.target.value.replace(/\D/g, ''))} />}
        </Field>
        <Field name="deathDate" label={t('Fecha en que nos dejó', 'Date she left us')} error={msg(errors.deathDate)} hint={t('Opcional.', 'Optional.')}>
          {(p) => <input {...p} type="date" name="deathDate" value={deathDate} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDeathDate(e.target.value)} />}
        </Field>
        <Field name="message" label={t('Unas palabras de la familia', 'A few words from the family')} error={msg(errors.message)} hint={t(`Opcional. Hasta ${MEMORIAL_LIMITS.message} caracteres (${message.length}).`, `Optional. Up to ${MEMORIAL_LIMITS.message} characters (${message.length}).`)}>
          {(p) => <textarea {...p} name="message" rows={5} maxLength={MEMORIAL_LIMITS.message} value={message} onChange={(e) => setMessage(e.target.value)} />}
        </Field>
        <fieldset className={`baja-photos${errors.photos ? ' has-error' : ''}`}>
          <legend>{t('Fotos', 'Photos')}</legend>
          {all.length === 0 ? (
            <p className="cfg-hint">{t('Este memorial no tiene fotos.', 'This memorial has no photos.')}</p>
          ) : (
            <>
              <p className="cfg-hint">{t('Desmarque las fotos que quiera quitar (se borran del memorial). Elija cuál es la principal.', 'Uncheck the photos you want to remove (they are deleted from the memorial). Choose the main one.')}</p>
              <ul className="baja-photo-grid">
                {all.map((p, i) => {
                  const on = keep.includes(p.key);
                  return (
                    <li key={p.key}>
                      <label className={on ? 'on' : undefined}>
                        <input id={i === 0 ? 'f-photos' : undefined} type="checkbox" checked={on} onChange={() => toggle(p.key)} />
                        <img src={p.url} alt={t(`Foto ${i + 1}`, `Photo ${i + 1}`)} loading="lazy" />
                      </label>
                      <label className="baja-skip">
                        <input type="radio" name="profile" disabled={!on} checked={profile === p.key} onChange={() => setProfile(p.key)} /> {t('Principal', 'Main')}
                      </label>
                    </li>
                  );
                })}
              </ul>
              <p className="cfg-hint">{t(`${keep.length} se quedan, ${all.length - keep.length} se quitan.`, `${keep.length} stay, ${all.length - keep.length} removed.`)}</p>
            </>
          )}
          {errors.photos && <p className="field-error" role="alert">{msg(errors.photos)}</p>}
        </fieldset>
        {failure && <p className="form-error" role="alert">{failure}</p>}
        <div className="modal-actions">
          <SubmitButton busy={saving}>{t('Guardar cambios', 'Save changes')}</SubmitButton>
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={onClose}>{t('Cancelar', 'Cancel')}</button>
        </div>
      </form>
    </Modal>
  );
}
