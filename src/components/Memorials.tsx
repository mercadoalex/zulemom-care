import { useEffect, useRef, useState } from 'react';
import type { MemorialView } from '../../amplify/functions/media-url/memorial';
import { MEMORIAL_LIMITS, validateTribute } from '../../amplify/functions/shared/memorial-validation';
import { getClient } from '../lib/client';
import { friendlyError } from '../lib/friendlyError';
import { useT } from '../lib/i18n';
import EditMemorial from './EditMemorial';
import Field from './Field';
import FormStatus, { type Result } from './FormStatus';
import { lifeSpan } from '../lib/lifeSpan';
import MemorialCard from './MemorialCard';
import Modal from './Modal';
import ShareMemorial from './ShareMemorial';
import SubmitButton from './SubmitButton';
import { useConfirm } from '../lib/confirm';

type Row = { id: string; name: string; birthYear?: number | null; deathDate?: string | null; shared?: boolean | null; candleCount?: number | null; photoKeys?: (string | null)[] | null; tributes?: unknown };

const parse = <T,>(v: unknown): T | null => (typeof v === 'string' ? (JSON.parse(v) as T) : ((v as T | null) ?? null));

/**
 * Memoriales de la familia (Familia › Memoriales): los de personas que ya no están. Cualquier miembro de la familia los ve
 * y deja un mensaje; el administrador también los borra. Viven mientras exista la cuenta.
 */
export default function Memorials({ careCircleId, isAdmin, openId }: { careCircleId: string; isAdmin: boolean; openId?: string }) {
  const client = getClient();
  const { t, lang } = useT();
  const ask = useConfirm();
  const [rows, setRows] = useState<Row[]>([]);
  const [result, setResult] = useState<Result>(null);
  const [view, setView] = useState<MemorialView | null>(null);
  const [writing, setWriting] = useState<MemorialView | null>(null);
  const [editing, setEditing] = useState<MemorialView | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);
  const [shareError, setShareError] = useState('');
  const [pinBusy, setPinBusy] = useState<string | null>(null);
  const [pinError, setPinError] = useState('');

  const [version, setVersion] = useState(0);
  const opened = useRef('');
  const openRef = useRef<(id: string, then: 'view') => Promise<void>>(async () => {});
  const load = () => setVersion((v) => v + 1);
  useEffect(() => {
    let alive = true;
    void client.models.Memorial.listMemorialByCareCircleId({ careCircleId }).then(({ data }) => {
      if (!alive) return;
      setRows(([...data] as unknown as Row[]).sort((a, b) => a.name.localeCompare(b.name)));
      // Enlace directo (/familia/memoriales/<id>, p. ej. justo después de crearlo): se abre solo, una vez.
      if (openId && opened.current !== openId && data.some((m) => m.id === openId)) {
        opened.current = openId;
        void openRef.current(openId, 'view');
      }
    });
    return () => {
      alive = false;
    };
  }, [client, careCircleId, version, openId]);

  async function open(id: string, then: 'view' | 'write' | 'edit') {
    setBusyId(id);
    try {
      const { data, errors } = await client.queries.memorialView({ memorialId: id });
      if (errors?.length || !data) throw new Error(errors?.[0]?.message ?? 'sin respuesta');
      const v = parse<MemorialView>(data)!;
      if (then === 'view') setView(v);
      else if (then === 'edit') setEditing(v);
      else {
        setText('');
        setErr('');
        setWriting(v);
      }
    } catch (e) {
      setResult({ kind: 'error', text: `${t('No se pudo abrir el memorial', 'Could not open the memorial')}: ${friendlyError(e instanceof Error ? e.message : undefined, t)}` });
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    openRef.current = open;
  });

  /** Destacar un mensaje (uno a la vez) o quitarle el destacado. Después se vuelve a leer el memorial. */
  async function pin(tributeId: string, pinned: boolean) {
    if (!view || pinBusy) return;
    setPinBusy(tributeId);
    setPinError('');
    try {
      const res = await client.mutations.pinMemorialTribute({ memorialId: view.id, tributeId, pinned });
      if (res.errors?.length) return setPinError(`${t('No se pudo cambiar', 'Could not change it')}: ${friendlyError(res.errors[0].message, t)}`);
      const fresh = await client.queries.memorialView({ memorialId: view.id });
      if (fresh.data) setView(parse<MemorialView>(fresh.data));
    } catch (x) {
      setPinError(`${t('No se pudo cambiar', 'Could not change it')}: ${friendlyError(x instanceof Error ? x.message : undefined, t)}`);
    } finally {
      setPinBusy(null);
    }
  }

  /** Borrar un mensaje: el administrador cualquiera; los demás, solo los suyos (el servidor lo vuelve a comprobar). */
  async function removeTribute(tributeId: string) {
    if (!view || pinBusy) return;
    const x = view.tributes.find((y) => y.id === tributeId);
    if (!(await ask({ title: t('¿Borrar este mensaje?', 'Delete this message?'), body: x ? `“${x.text.length > 120 ? `${x.text.slice(0, 120)}…` : x.text}” — ${x.author}` : undefined, confirmLabel: t('Borrar mensaje', 'Delete message'), danger: true, irreversible: true }))) return;
    setPinBusy(tributeId);
    setPinError('');
    try {
      const res = await client.mutations.removeMemorialTribute({ memorialId: view.id, tributeId });
      if (res.errors?.length) return setPinError(`${t('No se pudo borrar', 'Could not delete')}: ${friendlyError(res.errors[0].message, t)}`);
      const fresh = await client.queries.memorialView({ memorialId: view.id });
      if (fresh.data) setView(parse<MemorialView>(fresh.data));
      load();
    } catch (e) {
      setPinError(`${t('No se pudo borrar', 'Could not delete')}: ${friendlyError(e instanceof Error ? e.message : undefined, t)}`);
    } finally {
      setPinBusy(null);
    }
  }

  async function setShared(on: boolean) {
    if (!view || toggling) return;
    setToggling(true);
    setShareError('');
    try {
      const res = await client.mutations.setMemorialShared({ memorialId: view.id, shared: on });
      if (res.errors?.length) return setShareError(`${t('No se pudo cambiar', 'Could not change it')}: ${friendlyError(res.errors[0].message, t)}`);
      setView({ ...view, shared: on });
      load();
    } catch (x) {
      setShareError(`${t('No se pudo cambiar', 'Could not change it')}: ${friendlyError(x instanceof Error ? x.message : undefined, t)}`);
    } finally {
      setToggling(false);
    }
  }

  async function tribute(e: React.FormEvent) {
    e.preventDefault();
    if (!writing || saving) return;
    const bad = validateTribute(text);
    if (bad) {
      setErr(lang === 'en' ? bad.en : bad.es);
      return document.getElementById('f-tribute')?.focus();
    }
    setErr('');
    setSaving(true);
    try {
      const res = await client.mutations.addMemorialTribute({ memorialId: writing.id, text });
      if (res.errors?.length) return setErr(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(res.errors[0].message, t)}`);
      setWriting(null);
      setResult({ kind: 'ok', text: t('Tu mensaje quedó en el memorial.', 'Your message is now on the memorial.') });
      load();
    } catch (x) {
      setErr(`${t('No se pudo guardar', 'Could not save')}: ${friendlyError(x instanceof Error ? x.message : undefined, t)}`);
    } finally {
      setSaving(false);
    }
  }

  async function remove(r: Row) {
    if (!(await ask({ title: t(`¿Borrar el memorial de ${r.name}?`, `Delete the memorial for ${r.name}?`), body: t('Se borran sus fotos y mensajes.', 'Its photos and messages are deleted.'), confirmLabel: t('Borrar memorial', 'Delete memorial'), danger: true, irreversible: true }))) return;
    setBusyId(r.id);
    const { errors } = await client.mutations.removeMemorial({ memorialId: r.id });
    setBusyId(null);
    if (errors?.length) return setResult({ kind: 'error', text: `${t('No se pudo borrar', 'Could not delete')}: ${friendlyError(errors[0].message, t)}` });
    setResult({ kind: 'ok', text: t(`El memorial de ${r.name} se borró.`, `The memorial for ${r.name} was deleted.`) });
    load();
  }

  return (
    <div className="memorials">
      <FormStatus result={result} />
      {rows.length === 0 && <p className="empty">{t('Todavía no hay memoriales.', 'There are no memorials yet.')}</p>}
      <ul className="memorial-list">
        {rows.map((r) => (
          <li key={r.id} className="ui-card">
            <h3>{r.name}</h3>
            <p className="cfg-hint">
              {lifeSpan({ birthYear: r.birthYear ?? null, deathDate: r.deathDate ?? null })}
              {' · '}
              {r.shared === false ? ` · ${t('enlace apagado', 'link off')}` : ` · ${t('enlace activo', 'link active')}`}
              {' · '}
              {t(`${(r.photoKeys ?? []).length} fotos, ${(parse<unknown[]>(r.tributes) ?? []).length} mensajes, ${r.candleCount ?? 0} velas`, `${(r.photoKeys ?? []).length} photos, ${(parse<unknown[]>(r.tributes) ?? []).length} messages, ${r.candleCount ?? 0} candles`)}
            </p>
            <div className="dose-actions">
              <button type="button" className="btn" disabled={busyId !== null} onClick={() => void open(r.id, 'view')}>
                {busyId === r.id ? <span className="spin" aria-hidden="true" /> : null} {t('Ver el memorial', 'View the memorial')}
              </button>
              <button type="button" className="btn" disabled={busyId !== null} onClick={() => void open(r.id, 'write')}>{t('Escribir un mensaje', 'Write a message')}</button>
              {isAdmin && <button type="button" className="btn btn-secondary" disabled={busyId !== null} onClick={() => void open(r.id, 'edit')}>{t('Editar', 'Edit')}</button>}
              {isAdmin && <button type="button" className="btn btn-secondary" disabled={busyId !== null} onClick={() => void remove(r)}>{t('Borrar', 'Delete')}</button>}
            </div>
          </li>
        ))}
      </ul>

      <Modal open={!!view} title={view ? t(`Memorial de ${view.name}`, `Memorial for ${view.name}`) : ''} onClose={() => setView(null)}>
        {view && (
          <>
            {pinError && <p className="form-error" role="alert">{pinError}</p>}
            <MemorialCard view={view} onPin={isAdmin ? (id, on) => void pin(id, on) : undefined} pinBusy={pinBusy} onRemove={(id) => void removeTribute(id)} canRemoveAll={isAdmin} />
            <section className="memorial-share" aria-label={t('Compartir', 'Share')}>
              <h3>{t('Compartir el memorial', 'Share the memorial')}</h3>
              {isAdmin && (
                <label className="baja-skip">
                  <input type="checkbox" checked={view.shared} disabled={toggling} onChange={(e) => void setShared(e.target.checked)} /> {t('Enlace activo', 'Link active')}
                  {toggling && <span className="spin" aria-hidden="true" />}
                </label>
              )}
              {shareError && <p className="form-error" role="alert">{shareError}</p>}
              {view.shared && view.shareToken ? (
                <ShareMemorial url={`${window.location.origin}/memorial/${view.shareToken}`} name={view.name} />
              ) : (
                <p className="cfg-hint">{isAdmin ? t('El enlace está apagado: nadie puede abrir el memorial con él. Enciéndalo para compartirlo.', 'The link is off: nobody can open the memorial with it. Turn it on to share it.') : t('El enlace está apagado. Solo el administrador puede encenderlo.', 'The link is off. Only the admin can turn it on.')}</p>
              )}
            </section>
          </>
        )}
      </Modal>

      {editing && (
        <EditMemorial
          view={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setResult({ kind: 'ok', text: t('Los cambios del memorial quedaron guardados.', 'The memorial changes were saved.') });
            load();
          }}
        />
      )}

      <Modal open={!!writing} title={writing ? t(`Un mensaje para ${writing.name}`, `A message for ${writing.name}`) : ''} onClose={() => !saving && setWriting(null)} busy={saving}>
        {writing && (
          <form onSubmit={(e) => void tribute(e)} noValidate className="modal-form" aria-label={t('Mensaje', 'Message')}>
            <p className="cfg-hint"><span className="req" aria-hidden="true">*</span> {t('Obligatorio.', 'Required.')}</p>
            <Field name="tribute" label={t('Su mensaje', 'Your message')} required error={err} hint={t(`Hasta ${MEMORIAL_LIMITS.tribute} caracteres (${text.length}). Lo verá quien abra el memorial.`, `Up to ${MEMORIAL_LIMITS.tribute} characters (${text.length}). Anyone who opens the memorial will see it.`)}>
              {(p) => <textarea {...p} name="tribute" rows={5} maxLength={MEMORIAL_LIMITS.tribute} value={text} onChange={(e) => setText(e.target.value)} />}
            </Field>
            <div className="modal-actions">
              <SubmitButton busy={saving}>{t('Publicar mensaje', 'Post message')}</SubmitButton>
              <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setWriting(null)}>{t('Cancelar', 'Cancel')}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
