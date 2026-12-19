import { useEffect, useState } from 'react';
import { toE164Mx } from '../../amplify/functions/shared/phone';
import { getClient } from '../lib/client';
import { loadSipSettings, phoneEnabled, saveSipSettings, type SipSettings } from '../lib/phone';
import { membersOf, type ElderLite } from '../lib/types';

type Contact = { id: string; name: string; relationship?: string | null; phoneE164: string; allowlisted?: boolean | null };

/** Contactos del teléfono de la persona mayor, lista blanca y configuración de la tableta. */
export default function PhoneContacts({ elder }: { elder: ElderLite }) {
  const client = getClient();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [allowOnly, setAllowOnly] = useState(elder.phoneAllowlistOnly === true);
  const [form, setForm] = useState({ name: '', relationship: '', phone: '' });
  const [error, setError] = useState('');
  const [sip, setSip] = useState<SipSettings>(loadSipSettings() ?? { wssUrl: 'wss://pbx.casa.example:8089/ws', domain: 'pbx.casa.example', user: 'tablet', password: '' });
  const [saved, setSaved] = useState(false);

  const load = () => client.models.PhoneContact.listPhoneContactByElderId({ elderId: elder.id }).then(({ data }) => setContacts(data));
  useEffect(() => {
    void load();
    setAllowOnly(elder.phoneAllowlistOnly === true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elder.id]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const phoneE164 = toE164Mx(form.phone);
    if (!phoneE164) return setError('Número inválido');
    const { errors } = await client.models.PhoneContact.create({
      ...membersOf(elder),
      name: form.name.trim(),
      relationship: form.relationship.trim() || undefined,
      phoneE164,
      allowlisted: true,
    });
    if (errors?.length) return setError(errors[0].message);
    setForm({ name: '', relationship: '', phone: '' });
    void load();
  }

  async function toggleAllow(c: Contact) {
    await client.models.PhoneContact.update({ id: c.id, allowlisted: !(c.allowlisted ?? true) });
    void load();
  }

  async function setAllowlistOnly(v: boolean) {
    setAllowOnly(v);
    await client.mutations.saveElder({ elderId: elder.id, fields: JSON.stringify({ phoneAllowlistOnly: v }) });
  }

  return (
    <div>
      {!phoneEnabled && (
        <p className="empty">La telefonía está desactivada (VITE_ENABLE_PHONE=false). Los contactos se pueden registrar igual.</p>
      )}
      <form onSubmit={(e) => void add(e)}>
        <label>Nombre <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>{' '}
        <label>Parentesco <input value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })} placeholder="hijo" /></label>{' '}
        <label>Teléfono <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="55 1234 5678" /></label>{' '}
        <button className="btn" type="submit">Agregar</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <ul>
        {contacts.map((c) => (
          <li key={c.id}>
            {c.name}{c.relationship ? ` (${c.relationship})` : ''}, {c.phoneE164}{' '}
            <label>
              <input type="checkbox" checked={c.allowlisted ?? true} onChange={() => void toggleAllow(c)} /> Lista blanca
            </label>{' '}
            <button type="button" className="btn" onClick={() => void client.models.PhoneContact.delete({ id: c.id }).then(load)}>Quitar</button>
          </li>
        ))}
      </ul>
      <p>
        <label>
          <input type="checkbox" checked={allowOnly} onChange={(e) => void setAllowlistOnly(e.target.checked)} /> Solo dejar sonar la tableta para contactos de la lista blanca
          (los demás se desvían al teléfono normal o al buzón)
        </label>
      </p>

      <details>
        <summary>Configurar esta tableta como teléfono</summary>
        <p>Se guarda solo en este navegador. Ver docs/TELEPHONY.md.</p>
        {(['wssUrl', 'domain', 'user', 'password'] as const).map((k) => (
          <p key={k}>
            <label>
              {k}{' '}
              <input type={k === 'password' ? 'password' : 'text'} value={sip[k]} onChange={(e) => { setSip({ ...sip, [k]: e.target.value }); setSaved(false); }} size={36} />
            </label>
          </p>
        ))}
        <button type="button" className="btn" onClick={() => { saveSipSettings(sip); setSaved(true); }}>Guardar en esta tableta</button>
        {saved && <span role="status"> Guardado.</span>}
      </details>
    </div>
  );
}
