import { useEffect, useState } from 'react';
import { repositionHours } from '../../amplify/functions/shared/bedcare';
import { bathEveryDays, diaperHours, DENTURE_TIMES } from '../../amplify/functions/shared/hygiene';
import { bpLimits } from '../../amplify/functions/shared/vitals';
import { compartmentFor, compartmentLabel } from '../../amplify/functions/shared/pastillero';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon';
import { getClient } from '../lib/client';
import { useT } from '../lib/i18n';
import { elderAge, elderName } from '../lib/types';
import { useElder } from '../lib/useElder';
import { useMedicationPhotos } from '../lib/useMedicationPhotos';
import { useElderPhoto } from '../lib/useElderPhoto';

type Med = { id: string; name: string; dose?: string | null; instructions?: string | null; purpose?: string | null; schedule?: (string | null)[] | null; compartments?: (string | null)[] | null; active?: boolean | null };

/**
 * Ficha para la cuidadora de reemplazo (/ficha): lo que necesita saber quien llega por primera vez. Una hoja para
 * imprimir o guardar como PDF y mandar por WhatsApp. En español. Usa los estilos del reporte para el médico.
 */
export default function Ficha() {
  const client = getClient();
  const { t } = useT();
  const { elder, loaded } = useElder();
  const [meds, setMeds] = useState<Med[] | null>(null);
  const { photos } = useMedicationPhotos(elder?.id);
  const elderPhoto = useElderPhoto(elder?.id);

  useEffect(() => {
    if (!elder) return;
    let alive = true;
    client.models.Medication.listMedicationByElderId({ elderId: elder.id }).then(({ data }) => alive && setMeds((data as Med[]).filter((m) => m.active !== false)));
    return () => {
      alive = false;
    };
  }, [client, elder]);

  if (loaded && !elder) return <p className="empty">{t('Todavía no hay una persona registrada.', 'No person registered yet.')}</p>;
  if (!elder || !meds) return <p className="empty">{t('Cargando…', 'Loading…')}</p>;

  const name = elderName(elder);
  const age = elderAge(elder);
  const limits = bpLimits(elder);
  const byTime = meds
    .flatMap((m) => (m.schedule ?? []).filter((h): h is string => !!h).map((h) => ({ h, m })))
    .sort((a, b) => a.h.localeCompare(b.h));
  const contacts = (elder.emergencyContacts ?? []).filter((c): c is NonNullable<typeof c> => !!c);

  return (
    <section className="reporte" aria-labelledby="t-ficha">
      <div className="rep-tools no-print">
        <h1 id="t-ficha">{t('Ficha para la cuidadora de reemplazo', 'Sheet for the replacement caregiver')}</h1>
        <p className="cfg-intro">
          {t(
            'Lo que necesita saber quien viene por primera vez. Guárdela como PDF y mándela por WhatsApp, o imprímala y déjela junto a la cama. La ficha va en español.',
            'What someone coming for the first time needs to know. Save it as a PDF and send it by WhatsApp, or print it and leave it by the bed. The sheet is in Spanish.',
          )}
        </p>
        <p><button type="button" className="ui-btn ui-btn-primary" onClick={() => window.print()}><Icon name="upload" size={20} /> {t('Descargar o imprimir (PDF)', 'Download or print (PDF)')}</button></p>
      </div>

      <article className="rep-doc" lang="es" aria-label="Ficha">
        <header className="rep-head">
          <img src="/logo.png" alt="" className="rep-logo" />
          <div>
            <p className="rep-kicker">ZuleMom Care · Ficha para la cuidadora</p>
            <h2 className="rep-name">{elder.fullName || elder.name}</h2>
            <p className="rep-period">Dígale «{name}».{age ? ` ${age} años.` : ''}</p>
          </div>
          {elderPhoto.url && <img className="rep-photo" src={elderPhoto.url} alt={`Foto de ${name}`} />}
        </header>

        <h3>Lo más importante</h3>
        <dl className="rep-patient">
          <div><dt>Padecimientos</dt><dd>{elder.healthConditions || 'No registrados'}</dd></div>
          <div><dt>Alergias</dt><dd><strong>{elder.allergies || 'No registradas'}</strong></dd></div>
          <div><dt>Médico</dt><dd>{elder.doctorName ? `${elder.doctorName}${elder.doctorPhone ? ` · ${elder.doctorPhone}` : ''}` : 'No registrado'}</dd></div>
          <div><dt>Presión: avisar si</dt><dd>pasa de {limits.highSys}/{limits.highDia} o baja de {limits.lowSys}/{limits.lowDia}</dd></div>
        </dl>
        {elder.notes && <p><strong>Notas de la familia:</strong> {elder.notes}</p>}

        <h3>Medicinas del día</h3>
        {elder.pillbox && (
          <p>
            Usa un <strong>pastillero semanal</strong>: una cajita de color por día (domingo rosa, lunes naranja, martes amarillo, miércoles verde, jueves azul claro, viernes azul, sábado morado), cada una con mañana, tarde y noche. Tome las pastillas de la cajita del día y del compartimento de la hora.
            <span className="no-print"> <Link to="/pastillero">Ver la guía del pastillero</Link>.</span>
          </p>
        )}
        {byTime.length === 0 ? (
          <p>Sin medicinas con horario.</p>
        ) : (
          <table className="rep-table">
            <thead><tr><th scope="col">Hora</th><th scope="col">Medicina</th><th scope="col">Para qué / cómo</th>{elder.pillbox && <th scope="col">Pastillero</th>}</tr></thead>
            <tbody>
              {byTime.map(({ h, m }) => (
                <tr key={`${h}-${m.id}`}>
                  <td>{h}</td>
                  <th scope="row">{photos[m.id] && <img src={photos[m.id]} alt="" className="pb-photo" />}{m.name}{m.dose ? ` ${m.dose}` : ''}</th>
                  <td>{[m.purpose ? `para ${m.purpose}` : '', m.instructions ?? ''].filter(Boolean).join('. ') || '—'}</td>
                  {elder.pillbox && <td>{(() => { const c = compartmentFor(m, h); return c ? compartmentLabel(c) : 'fuera del pastillero'; })()}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <section className="rep-section">
          <h3>Cuidados de todos los días</h3>
          <ul>
            <li><strong>Pañal y protector de cama:</strong> revisar cada {diaperHours(elder)} horas y cambiarla en cuanto se moje o se ensucie. Limpiar de adelante hacia atrás y secar bien sin tallar.</li>
            <li><strong>Postura:</strong> cambiarla de lado cada {repositionHours(elder)} horas de día (derecho, boca arriba, izquierdo), con almohadas para que los talones no toquen la cama.</li>
            <li><strong>Para comer y beber:</strong> sentarla a 45° o más y que siga así 30 minutos después. Bocados pequeños y despacio.</li>
            <li><strong>Dentadura y boca:</strong> {DENTURE_TIMES} veces al día. De noche, la dentadura en un vaso con agua limpia.</li>
            <li><strong>Pies:</strong> revisarlos todos los días (planta, talón y entre los dedos). Si hay una herida o ampolla, avisar a la familia.</li>
            <li><strong>Baño completo:</strong> cada {bathEveryDays(elder) === 1 ? 'día' : `${bathEveryDays(elder)} días`}, con agua tibia, tapando lo que no se está lavando.</li>
            <li><strong>Piel:</strong> revisar una vez al día las zonas de hueso (talones, caderas, espalda baja) y poner crema neutra.</li>
          </ul>
        </section>

        <section className="rep-section">
          <h3>Si algo pasa</h3>
          <ul>
            <li>Dolor de pecho, falta de aire, una caída, desmayo o confusión repentina: <strong>llame al 911</strong> y luego a la familia.</li>
            <li>Fiebre, una herida en la piel o en los pies, orina con olor fuerte, o si no quiere comer ni tomar líquidos: avise a la familia el mismo día.</li>
            <li>Antes de darle una medicina que no sabe si ya se tomó, pregunte a la familia: no se la dé dos veces.</li>
          </ul>
          {contacts.length > 0 && (
            <table className="rep-table">
              <thead><tr><th scope="col">Contacto</th><th scope="col">Parentesco</th><th scope="col">Teléfono</th></tr></thead>
              <tbody>{contacts.map((c) => <tr key={c.phone}><th scope="row">{c.name}</th><td>{c.relationship || '—'}</td><td>{c.phone}</td></tr>)}</tbody>
            </table>
          )}
        </section>

        <section className="rep-section">
          <h3>La app ZuleMom Care</h3>
          <p>Si la familia la invita, le llega un correo para entrar. En «Hoy» verá qué toca (medicinas, pañal, postura) y puede anotar cada cuidado con un toque. La familia lo ve al momento.</p>
        </section>

        <footer className="rep-foot">
          <p>Ficha preparada por la familia en ZuleMom Care. No sustituye las indicaciones de su médico.</p>
        </footer>
      </article>
    </section>
  );
}
