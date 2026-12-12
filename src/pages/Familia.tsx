import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AlertsList from '../components/AlertsList';
import BookShelf from '../components/BookShelf';
import FreeBooks from '../components/FreeBooks';
import CallsToday from '../components/CallsToday';
import FamilyPhotos from '../components/FamilyPhotos';
import FamilyNews from '../components/FamilyNews';
import Coverage from '../components/Coverage';
import ListeningToday from '../components/ListeningToday';
import PhoneContacts from '../components/PhoneContacts';
import TvSection from '../components/TvSection';
import VoiceRecorder from '../components/VoiceRecorder';
import { getClient } from '../lib/client';
import { useRole } from '../lib/roles';
import { useElder } from '../lib/useElder';
import { elderName, membersOf, type ElderLite } from '../lib/types';

const CODE_TTL_MIN = 15;

/** Dashboard familiar: alertas, escucha del día, voces, estante, libros y vinculación de Alexa. */
export default function Familia() {
  const client = getClient();
  const role = useRole();
  const canEdit = role === 'FAMILY';
  const { elders, elder, elderId, setElderId } = useElder();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [reminders, setReminders] = useState<{ id: string; enabled: boolean }[]>([]);

  useEffect(() => {
    if (!elderId) return;
    client.models.AlexaLink.listAlexaLinkByElderId({ elderId }, { filter: { status: { eq: 'LINKED' } } }).then(({ data }) =>
      setReminders(data.map((l) => ({ id: l.id, enabled: l.remindersEnabled === true }))),
    );
  }, [client, elderId]);

  async function toggleReminders(enabled: boolean) {
    setError('');
    for (const l of reminders) {
      const { errors } = await client.models.AlexaLink.update({ id: l.id, remindersEnabled: enabled });
      if (errors?.length) return setError(errors[0].message);
    }
    setReminders(reminders.map((l) => ({ ...l, enabled })));
  }

  // Código de 6 dígitos que Zulemom/cuidador dicta una sola vez a Alexa (sin account linking OAuth).
  async function generateCode(e: ElderLite) {
    setError('');
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const c = String(100000 + (buf[0] % 900000));
    const { errors } = await client.models.AlexaLink.create({
      ...membersOf(e),
      code: c,
      status: 'PENDING',
      expiresAt: new Date(Date.now() + CODE_TTL_MIN * 60_000).toISOString(),
    });
    if (errors?.length) return setError(errors[0].message);
    setCode(c);
  }

  return (
    <section aria-labelledby="t-familia">
      <h1 id="t-familia">Familia</h1>
      {elders.length > 1 && (
        <p>
          <label>
            Persona{' '}
            <select value={elderId} onChange={(e) => { setElderId(e.target.value); setCode(''); }}>
              {elders.map((e) => (
                <option key={e.id} value={e.id}>{elderName(e)}</option>
              ))}
            </select>
          </label>
        </p>
      )}
      {!elder && (
        <p className="empty">
          Todavía no hay una persona registrada. Regístrela en <Link to="/configuracion">Configuración</Link>.
        </p>
      )}

      {elder && (
        <>
          <p className="help">Datos de {elderName(elder)}, equipo de cuidado y avisos: <Link to="/configuracion">Configuración</Link>.</p>

          <h2 id="noticias">Noticias para {elderName(elder)}</h2>
          <FamilyNews elder={elder} canCreate={role === 'FAMILY' || role === 'CAREGIVER'} canDelete={canEdit} />

          <h2 id="cobertura">Cuidadora y respaldo</h2>
          <Coverage elder={elder} canEdit={canEdit} />

          <h2>Alertas</h2>
          <AlertsList elder={elder} />

          <h2>Entretenimiento de hoy</h2>
          <ListeningToday elder={elder} />
          {/* TODO: DailySummary del día (client.generations.dailySummary) con los minutos escuchados en `events`. */}

          <h2 id="fotos">Fotos de la familia</h2>
          <FamilyPhotos elder={elder} canEdit={canEdit} />

          <h2>Voces de la familia</h2>
          <VoiceRecorder elder={elder} />

          <h2>Estante de {elderName(elder)}</h2>
          <BookShelf elder={elder} />

          <h2>Libros libres</h2>
          <FreeBooks elder={elder} />

          <h2>Tele</h2>
          <TvSection elder={elder} />

          <h2>Contactos del teléfono</h2>
          <PhoneContacts elder={elder} />

          <h2>Llamadas de hoy</h2>
          <CallsToday elder={elder} />

          <h2>Vincular Alexa</h2>
          <p>
            Genere un código y dígalo una vez a Alexa: “Alexa, abre mi cuidadora” y luego “mi código es…”. Vence en{' '}
            {CODE_TTL_MIN} minutos.
          </p>
          <p>
            <button type="button" className="btn" onClick={() => void generateCode(elder)}>
              Generar código para {elderName(elder)}
            </button>{' '}
            {code && <strong aria-live="polite" className="code">{code}</strong>}
          </p>
          {canEdit && reminders.length > 0 && (
            <p>
              <label>
                <input type="checkbox" checked={reminders.every((r) => r.enabled)} onChange={(e) => void toggleReminders(e.target.checked)} />{' '}
                Recordatorios de pastillas en Alexa (a cada hora de toma, Alexa le dice: “{elderName(elder)}, es hora de su pastilla”)
              </label>
              <br />
              <small>Después de activarlos, {elderName(elder)} o usted deben aceptar el permiso en la app de Alexa (aparece una tarjeta al abrir la skill).</small>
            </p>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
