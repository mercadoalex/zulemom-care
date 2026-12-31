import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../lib/i18n';
import { LangSwitch } from '../components/LangProvider';

/** Dirección de soporte. Requiere que el correo de zulemom.care esté habilitado (ver PENDIENTES, URGENTE). */
export const SUPPORT_EMAIL = 'ayuda@zulemom.care';
const ECHO_URL = 'https://www.amazon.com.mx/s?k=echo+dot';

function Detail({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="help-detail">
      <summary>{title}</summary>
      <div className="help-body">{children}</div>
    </details>
  );
}


type Who = 'admin' | 'familia' | 'cuidadora';
const WHO: Who[] = ['admin', 'familia', 'cuidadora'];
const WHO_KEY = 'zc.help.who';

/** Pestaña inicial: ?para=... en la dirección, luego lo último que se eligió, y por último administración. */
function initialWho(): Who {
  try {
    const q = new URLSearchParams(window.location.search).get('para');
    if (q && (WHO as string[]).includes(q)) return q as Who;
    const saved = window.localStorage.getItem(WHO_KEY);
    if (saved && (WHO as string[]).includes(saved)) return saved as Who;
  } catch {
    /* sin acceso al almacenamiento: se usa el valor por defecto */
  }
  return 'admin';
}

function Steps({ items }: { items: string[] }) {
  return (
    <ol>
      {items.map((x) => (
        <li key={x}>{x}</li>
      ))}
    </ol>
  );
}

function RoleTabs() {
  const { t } = useT();
  const [who, setWho] = useState<Who>(initialWho);
  const labels: Record<Who, string> = {
    admin: t('Administrador/a', 'Admin'),
    familia: t('Familia', 'Family'),
    cuidadora: t('Cuidador/a', 'Caregiver'),
  };
  const pick = (w: Who) => {
    setWho(w);
    try {
      window.localStorage.setItem(WHO_KEY, w);
      const u = new URL(window.location.href);
      u.searchParams.set('para', w);
      window.history.replaceState(null, '', u);
    } catch {
      /* no es esencial */
    }
  };

  const content: Record<Who, ReactNode> = {
    admin: (
      <>
        <p>{t('La primera persona de la familia que entra queda como administradora. Estos son los pasos, en orden:', 'The first family member to sign in becomes the admin. These are the steps, in order:')}</p>
        <Steps items={[
          t('Entre a Configuración › Datos y registre a la persona: nombre, edad, padecimientos, alergias, doctor, contactos de emergencia. Ahí elige si se le habla de tú o de usted.', 'Go to Settings › Details and register the person: name, age, conditions, allergies, doctor, emergency contacts. There you choose whether to address her formally or informally.'),
          t('En Medicinas, agregue cada medicina con su dosis y horario. Puede tomarle foto a la receta para llenar los datos.', 'In Medications, add each medication with its dose and schedule. You can photograph the prescription to fill in the details.'),
          t('En Configuración › Equipo, invite a la familia y a la cuidadora (hasta 30 personas activas). Cada una necesita su propio correo; no se puede repetir uno dentro del mismo círculo. Recibe un correo con una contraseña temporal.', 'In Settings › Team, invite the family and the caregiver (up to 30 active people). Each needs their own email; one cannot be repeated within the same circle. They get an email with a temporary password.'),
          t('En Equipo verá la etiqueta "NO verificado" junto a quien aún no ha entrado con su contraseña. Cuando entra por primera vez, cambia a "Verificado".', 'In Team you will see a "NOT verified" tag next to anyone who has not yet signed in with their password. After their first sign-in it changes to "Verified".'),
          t('Vincule la tableta: Configuración › Tableta genera un código. En la tableta abra la dirección de la app seguida de /tableta y escriba el código. Esa tableta solo abre la pantalla de la persona.', 'Link the tablet: Settings › Tablet generates a code. On the tablet open the app address followed by /tableta and type the code. That tablet only opens the person\'s screen.'),
          t('Vincule Alexa: en Familia › Alexa genere un código de 6 dígitos (dura 15 minutos). Diga "Alexa, abre mi cuidadora" y dicte el código una vez.', 'Link Alexa: in Family › Alexa generate a 6-digit code (valid for 15 minutes). Say "Alexa, abre mi cuidadora" and read the code once.'),
          t('En Configuración › Avisos defina quién recibe el correo diario y los SMS, y en qué idioma (español o inglés) lo recibe cada persona.', 'In Settings › Notifications set who gets the daily email and texts, and in which language (Spanish or English) each person gets it.'),
          t('Pruebe: en la tableta toque "Necesito ayuda" y compruebe que la familia y la cuidadora reciben el aviso.', 'Test it: tap "I need help" on the tablet and check that the family and the caregiver get the alert.'),
        ]} />
        <p>{t('Lo que solo hace el administrador: invitar, desactivar y borrar personas del equipo, vincular la tableta, ceder el papel, descargar todos los datos y eliminar la cuenta. Los SMS solo llegan a números ya verificados por Amazon mientras el servicio esté en pruebas.', 'What only the admin does: invite, deactivate and delete team members, link the tablet, hand over the role, download all the data and delete the account. Texts only reach numbers already verified by Amazon while the service is in testing.')}</p>
      </>
    ),
    familia: (
      <>
        <p>{t('Para quien recibe una invitación por correo. No tiene que configurar nada: la familia ve el día completo y solo recibe avisos cuando algo requiere atención.', 'For anyone who gets an invitation by email. There is nothing to set up: the family sees the whole day and only gets alerts when something needs attention.')}</p>
        <Steps items={[
          t('Abra el correo de invitación y entre con la contraseña temporal. La app le pedirá una nueva.', 'Open the invitation email and sign in with the temporary password. The app will ask you for a new one.'),
          t('Revise Hoy: lo que toca ahora, el resumen del día y quién anotó cada cosa.', 'Check Today: what is due now, the day\'s summary and who logged each item.'),
          t('En Mi cuenta elija sus avisos: correo diario, SMS de alerta y horas de silencio. También el idioma del correo, español o inglés.', 'In My account choose your notifications: daily email, alert texts and quiet hours. Also the email language, Spanish or English.'),
          t('En Familia suba fotos y voces: la persona las ve y las oye en su tableta. También puede dejar noticias, libros y programas de tele.', 'In Family upload photos and voices: she sees and hears them on her tablet. You can also leave news, books and TV shows.'),
          t('En Análisis vea las gráficas y descargue el Reporte para el médico, que se imprime como PDF.', 'In Insights see the charts and download the Doctor\'s report, which prints as a PDF.'),
          t('Cuando una alerta le pida atender, toque "Ya voy" en el enlace del SMS para que la persona lo sepa y el resto de la familia no duplique la llamada.', 'When an alert asks for attention, tap "Ya voy" in the text message link so she knows and the rest of the family does not duplicate the call.'),
        ]} />
        <p>{t('Puede editar las medicinas y la información de Familia. Invitar gente, la tableta y los datos del círculo son del administrador; si toca algo que no le corresponde, la app se lo explica.', 'You can edit medications and the Family section. Inviting people, the tablet and the circle\'s data belong to the admin; if you tap something that is not yours, the app explains why.')}</p>
      </>
    ),
    cuidadora: (
      <>
        <p>{t('Pensada para usarse con una mano y en segundos. Todo lo que anota queda a la vista de la familia, con su nombre.', 'Designed to be used with one hand and in seconds. Everything you log is visible to the family, with your name.')}</p>
        <Steps items={[
          t('Abra el correo de invitación y entre con la contraseña temporal. La app le pedirá una nueva. Si no llega, revise la carpeta de correo no deseado o pida al administrador que lo revise.', 'Open the invitation email and sign in with the temporary password. The app will ask you for a new one. If it does not arrive, check your spam folder or ask the admin to check it.'),
          t('En Hoy, "Ahora toca" le dice lo pendiente en orden de urgencia: pastillas, cambios de postura, aseo y presión. Toque el botón de cada tarjeta para anotarlo.', 'On Today, "Up next" lists what is pending in order of urgency: pills, repositioning, hygiene and blood pressure. Tap the button on each card to log it.'),
          t('Pastillas: marque Tomada o Rechazada. Si se equivoca, "Deshacer" la regresa a pendiente.', 'Pills: mark Taken or Refused. If you make a mistake, "Undo" puts it back to pending.'),
          t('Cuidados en cama y Aseo: anote cada cambio de postura, pañal, dentadura, pies y baño. Si nota piel irritada, anótelo ahí.', 'Bed care and Hygiene: log each repositioning, diaper, dentures, feet and bath. If you notice irritated skin, note it there.'),
          t('Presión y peso: una lectura al día antes de las 12:00. Si está fuera de los límites, la app avisa a la familia.', 'Blood pressure and weight: one reading a day before 12:00. If it is out of the limits, the app alerts the family.'),
          t('Si necesita un descanso, la familia lo pone en Familia › Cuidadora y respaldo. Si un día queda sin cobertura, la app lo avisa.', 'If you need a day off, the family sets it in Family › Caregiver and backup. If a day is left uncovered, the app warns them.'),
        ]} />
        <p>{t('No ve Configuración ni los datos del círculo: solo lo que necesita para cuidar. Si algo no le deja hacer, la app se lo explica con un mensaje.', 'You do not see Settings or the circle\'s data: only what you need to give care. If something is not allowed, the app explains why with a message.')}</p>
      </>
    ),
  };

  return (
    <div className="tabs">
      <div role="tablist" aria-label={t('Elija su papel', 'Choose your role')} className="tablist">
        {WHO.map((w) => (
          <button key={w} type="button" role="tab" id={`who-${w}`} aria-controls={`who-panel-${w}`} aria-selected={who === w} tabIndex={who === w ? 0 : -1} className="tab"
            onClick={() => pick(w)}
            onKeyDown={(e) => {
              const i = WHO.indexOf(w);
              const next = e.key === 'ArrowRight' ? WHO[(i + 1) % WHO.length] : e.key === 'ArrowLeft' ? WHO[(i - 1 + WHO.length) % WHO.length] : null;
              if (next) {
                e.preventDefault();
                pick(next);
                document.getElementById(`who-${next}`)?.focus();
              }
            }}>
            {labels[w]}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`who-panel-${who}`} aria-labelledby={`who-${who}`} className="tabpanel" tabIndex={0}>
        {content[who]}
      </div>
    </div>
  );
}

/**
 * /ayuda: de qué trata la app, lo que hace falta en casa, los primeros pasos y una guía por pantalla.
 * Se abre con y sin sesión (App.tsx la saca del Authenticator), así que no puede leer datos del círculo.
 */
export default function Ayuda({ standalone = false }: { standalone?: boolean }) {
  const { t, lang } = useT();
  const subject = encodeURIComponent(t('Ayuda con Zulemom Care', 'Help with Zulemom Care'));
  const Wrap = standalone ? 'main' : 'section';
  return (
    <Wrap className="help" aria-labelledby="t-ayuda">
      {standalone && (
        <p className="help-top">
          <a href="/">← {t('Entrar a la app', 'Open the app')}</a> <LangSwitch />
        </p>
      )}
      <h1 id="t-ayuda">{t('Ayuda y cómo comenzar', 'Help and getting started')}</h1>

      <section className="help-need" aria-labelledby="t-need">
        <h2 id="t-need">{t('Antes de empezar: lo que hace falta', 'Before you start: what you need')}</h2>
        <ul>
          <li>
            <strong>{t('Un aparato con Alexa', 'An Alexa device')}</strong>{' '}
            {t(
              '(un Echo Dot, Pop o Show vendido en México, con Alexa en español de México). Es lo que permite a la persona hablarle a la casa sin tocar nada. Sin él, la app funciona, pero tendrá que tocar la pantalla de la tableta.',
              '(an Echo Dot, Pop or Show sold in Mexico, with Alexa in Mexican Spanish). It lets the person talk to the house without touching anything. Without it the app works, but she will have to tap the tablet screen.',
            )}{' '}
            <a href={ECHO_URL} target="_blank" rel="noreferrer">{t('Ver Echo Dot en Amazon México (consulte el precio actual)', 'See Echo Dot on Amazon Mexico (check the current price)')}</a>
            <br />
            <img className="help-echo" src="/echo-dot.png" alt={t('Un Echo Dot (tercera generación) con su anillo de luz azul', 'An Echo Dot (3rd generation) with its blue light ring')} width={240} height={160} loading="lazy" />
          </li>
          <li>
            <strong>{t('Google Assistant y Siri no funcionan.', 'Google Assistant and Siri do not work.')}</strong>{' '}
            {t('Hoy el único asistente de voz compatible es Alexa.', 'Today the only supported voice assistant is Alexa.')}
          </li>
          <li>
            <strong>{t('Una tableta o cualquier aparato con navegador moderno', 'A tablet or any device with a modern browser')}</strong>{' '}
            {t(
              'para la pantalla de la persona. Es una página web, no una app: Android con Chrome, iPad con Safari, Chromebook o una computadora deberían servir. Aún no se ha probado en todos.',
              'for the person\'s screen. It is a web page, not an app: Android with Chrome, iPad with Safari, a Chromebook or a computer should work. It has not been tested on all of them yet.',
            )}
          </li>
          <li>
            <strong>{t('Un correo para cada persona del equipo', 'An email address for each team member')}</strong>{' '}
            {t('(la invitación llega por correo, con una contraseña temporal).', '(the invitation arrives by email, with a temporary password).')}
          </li>
        </ul>
      </section>

      <section aria-labelledby="t-what">
        <h2 id="t-what">{t('De qué se trata', 'What it is')}</h2>
        <p>
          {t(
            'Zulemom Care es un lugar compartido para cuidar a una persona que casi no ve y pasa el día en cama. La cuidadora anota en segundos lo que hace (pastillas, posturas, aseo, comidas, presión). La familia ve el día completo desde cualquier lugar y solo recibe avisos cuando algo requiere atención. Y la persona tiene una tableta hecha para su vista, con letra gigante, y una skill de Alexa para pedir ayuda o confirmar su pastilla con la voz.',
            'Zulemom Care is a shared place to care for someone who can barely see and spends the day in bed. The caregiver logs what they do in seconds (pills, repositioning, hygiene, meals, blood pressure). The family sees the whole day from anywhere and only gets alerts when something needs attention. And the person has a tablet made for her eyes, with giant type, and an Alexa skill to ask for help or confirm her pill by voice.',
          )}
        </p>
        <p>
          {t(
            'No diagnostica ni reemplaza a un médico: el análisis son reglas fijas que siempre terminan en "coméntelo con su médico".',
            'It does not diagnose or replace a doctor: the insights are fixed rules that always end with "talk to her doctor".',
          )}
        </p>
      </section>

      <section aria-labelledby="t-first">
        <h2 id="t-first">{t('Primeros pasos, según su papel', 'First steps, by role')}</h2>
        <RoleTabs />
      </section>

      <section aria-labelledby="t-tabs">
        <h2 id="t-tabs">{t('Las pantallas, en una línea', 'The screens, in one line each')}</h2>
        <dl className="help-dl">
          <dt>{t('Hoy', 'Today')}</dt>
          <dd>{t('Lo que toca ahora y el resumen del día. Es donde la cuidadora anota.', 'What is due now and the day\'s summary. It is where the caregiver logs things.')}</dd>
          <dt>{t('Familia', 'Family')}</dt>
          <dd>{t('Noticias, cuidadora y respaldo, alertas, fotos y voces, entretenimiento, teléfono, Alexa e historial.', 'News, caregiver and backup, alerts, photos and voices, entertainment, phone, Alexa and history.')}</dd>
          <dt>{t('Medicinas', 'Medications')}</dt>
          <dd>{t('La lista de medicinas, sus horarios y el pastillero semanal.', 'The medication list, its schedule and the weekly pill organizer.')}</dd>
          <dt>{t('Análisis', 'Insights')}</dt>
          <dd>{t('Gráficas y observaciones sobre lo registrado. No diagnostica.', 'Charts and observations about what was logged. It does not diagnose.')}</dd>
          <dt>{t('Modo de la persona', 'Person\'s tablet')}</dt>
          <dd>{t('Su pantalla: la pregunta de la pastilla, fotos de la familia, "Necesito ayuda".', 'Her screen: the pill question, family photos, "I need help".')}</dd>
          <dt>{t('Configuración', 'Settings')}</dt>
          <dd>{t('Para la familia (lo delicado, solo el administrador): datos de la persona, equipo, tableta, respaldo, avisos y cuenta. La cuidadora no la ve.', 'For the family (sensitive parts, admin only): the person\'s details, team, tablet, backup, notifications and account. The caregiver does not see it.')}</dd>
          <dt>{t('Mi cuenta', 'My account')}</dt>
          <dd>{t('Su nombre, su papel y sus avisos.', 'Your name, your role and your notifications.')}</dd>
        </dl>
      </section>

      <section aria-labelledby="t-detail">
        <h2 id="t-detail">{t('Cada pantalla, en detalle', 'Each screen in detail')}</h2>

        <Detail title={t('Hoy', 'Today')}>
          <p>{t('Arriba, "Ahora toca" junta lo pendiente en orden de urgencia: pastillas, cambios de postura, aseo, la presión del día y los cuidados diarios. Cada tarjeta tiene su botón para anotar. Abajo, un resumen con medicinas, presión, postura, aseo, comida, líquidos y ánimo. Después, siete pestañas:', 'At the top, "Up next" gathers what is pending in order of urgency: pills, repositioning, hygiene, the day\'s blood pressure and daily care. Each card has its button to log. Below, a summary of medications, blood pressure, position, hygiene, meals, fluids and mood. Then seven tabs:')}</p>
          <ul>
            <li><strong>{t('Programa', 'Schedule')}</strong>: {t('las tomas del día en orden. Marque Tomada o Rechazada; "Deshacer" la regresa a pendiente.', 'the day\'s doses in order. Mark Taken or Refused; "Undo" puts it back to pending.')}</li>
            <li><strong>{t('Cuidados en cama', 'Bed care')}</strong>: {t('cambios de postura (cada 2 o 3 horas), piel y movilización suave.', 'repositioning (every 2 or 3 hours), skin check and gentle range-of-motion.')}</li>
            <li><strong>{t('Aseo', 'Hygiene')}</strong>: {t('pañal, dentadura, pies (por la diabetes) y baño. Anota también lo que se notó, como piel irritada.', 'diaper, dentures, feet (because of diabetes) and bath. It also logs what was noticed, such as irritated skin.')}</li>
            <li><strong>{t('Presión y peso', 'Blood pressure & weight')}</strong>: {t('una lectura al día antes de las 12:00. Si está fuera de los límites, avisa.', 'one reading a day before 12:00. If it is out of the limits, it alerts.')}</li>
            <li><strong>{t('Compañía', 'Company')}</strong>: {t('quién la visitó y cómo estaba de ánimo.', 'who visited and how her mood was.')}</li>
            <li><strong>{t('Registrar', 'Log')}</strong>: {t('comidas, líquidos y notas rápidas, también por voz.', 'meals, fluids and quick notes, also by voice.')}</li>
            <li><strong>{t('Bitácora', 'Activity')}</strong>: {t('todo lo anotado hoy, con quién lo anotó.', 'everything logged today, with who logged it.')}</li>
          </ul>
        </Detail>

        <Detail title={t('Familia', 'Family')}>
          <ul>
            <li><strong>{t('Noticias', 'News')}</strong>: {t('cumpleaños y noticias que la tableta y Alexa le dicen a la persona.', 'birthdays and news that the tablet and Alexa tell the person.')}</li>
            <li><strong>{t('Cuidadora y respaldo', 'Caregiver and backup')}</strong>: {t('calendario de descansos y de quién cubre. Si un día queda sin nadie, la app avisa y "Pedir reemplazo" arma el mensaje para WhatsApp, llamada o correo. La app nunca contacta a nadie por su cuenta.', 'calendar of days off and who covers. If a day has nobody, the app warns you and "Request a replacement" prepares the message for WhatsApp, a call or email. The app never contacts anyone on its own.')}</li>
            <li><strong>{t('Alertas', 'Alerts')}</strong>: {t('lo que pidió una decisión o fue urgente, con quién lo atendió.', 'what needed a decision or was urgent, and who handled it.')}</li>
            <li><strong>{t('Fotos y voces', 'Photos and voices')}</strong>: {t('lo que la persona ve y oye en su tableta. Las fotos pierden su ubicación antes de subirse.', 'what the person sees and hears on her tablet. Photos lose their location before upload.')}</li>
            <li><strong>{t('Entretenimiento', 'Entertainment')}</strong>: {t('lo que escuchó hoy, su estante de libros y la tele.', 'what she listened to today, her book shelf and TV.')}</li>
            <li><strong>{t('Teléfono', 'Phone')}</strong>: {t('quién puede llamarle y las llamadas de hoy. Es un prototipo.', 'who can call her and today\'s calls. It is a prototype.')}</li>
            <li><strong>Alexa</strong>: {t('vincular el Echo con un código y activar los recordatorios de pastillas.', 'link the Echo with a code and turn on the pill reminders.')}</li>
            <li><strong>{t('Historial de cambios', 'Change history')}</strong>: {t('quién cambió qué y cuándo en medicinas, datos y equipo.', 'who changed what and when in medications, details and team.')}</li>
          </ul>
        </Detail>

        <Detail title={t('Medicinas', 'Medications')}>
          <p>{t('Cada medicina tiene dosis, horarios y, si quiere, una foto para reconocerla. La familia las edita; la cuidadora las ve y marca las tomas. Con el pastillero semanal activado, cada toma indica su cajita de color y su compartimento (mañana, tarde o noche). Hay una guía imprimible para llenarlo.', 'Each medication has a dose, schedule and, optionally, a photo to recognize it. The family edits them; the caregiver sees them and marks the doses. With the weekly organizer on, each dose shows its colored box and compartment (morning, afternoon or night). There is a printable guide to fill it.')}</p>
        </Detail>

        <Detail title={t('Análisis', 'Insights')}>
          <p>{t('"Lo que conviene revisar" resume patrones con reglas fijas, por ejemplo días sin evacuar o una presión que se sale de los límites. Las gráficas muestran presión, peso y otros datos por periodo. Mientras más se registre, más útil es. El reporte para el médico se descarga o se imprime como PDF desde el navegador. Nunca da un diagnóstico.', '"What is worth checking" summarizes patterns with fixed rules, for example days without a bowel movement or blood pressure outside the limits. Charts show blood pressure, weight and more over a period. The more is logged, the more useful it is. The doctor\'s report downloads or prints as a PDF from the browser. It never gives a diagnosis.')}</p>
        </Detail>

        <Detail title={t('La tableta de la persona', 'The person\'s tablet')}>
          <p>{t('Letra gigante y poco contraste visual. Pregunta por la pastilla a su hora, muestra fotos de la familia como salvapantallas, reproduce mensajes de voz y tiene el botón "Necesito ayuda": pregunta qué necesita, avisa a quien corresponde y, cuando alguien contesta "Ya voy", se lo dice. Hay que tocar la pantalla una vez al encenderla, porque el navegador no permite audio ni micrófono sin un toque.', 'Giant type and little visual noise. It asks about the pill at its time, shows family photos as a screensaver, plays voice messages and has the "I need help" button: it asks what she needs, alerts the right person and, when someone answers "On my way", tells her. Tap the screen once when it starts, because the browser does not allow audio or microphone without a tap.')}</p>
        </Detail>

        <Detail title={t('Configuración', 'Settings')}>
          <ul>
            <li><strong>{t('Datos de la persona', 'Person\'s details')}</strong>: {t('datos médicos, contactos, límites de presión y cómo se le habla (tú o usted).', 'medical details, contacts, blood pressure limits and how she is addressed (informal or formal).')}</li>
            <li><strong>{t('Equipo e invitaciones', 'Team and invitations')}</strong>: {t('quién ayuda, con qué papel y su horario. Para quitar a alguien: primero Desactivar (pierde el acceso y se puede reactivar) y, ya inactiva, Borrar para siempre.', 'who helps, in what role and their schedule. To remove someone: first Deactivate (they lose access and can be reactivated) and, once inactive, Delete for good.')}</li>
            <li><strong>{t('Tableta', 'Tablet')}</strong>: {t('el código para vincularla y desvincularla.', 'the code to link it, and to unlink it.')}</li>
            <li><strong>{t('Respaldo', 'Backup')}</strong>: {t('agencias y suplentes a quienes pedir reemplazo.', 'agencies and stand-ins to ask for a replacement.')}</li>
            <li><strong>{t('Avisos', 'Notifications')}</strong>: {t('quién recibe el correo diario y los SMS, y lo que se ha enviado.', 'who gets the daily email and the texts, and what has been sent.')}</li>
            <li><strong>{t('Personas que cuidamos', 'People we care for')}</strong>: {t('agregar a otra persona al mismo círculo.', 'add another person to the same circle.')}</li>
            <li><strong>{t('Administrador', 'Admin')}</strong>: {t('descargar una copia de todos los datos, ceder el papel de administrador y eliminar la cuenta (se escribe "Si entiendo").', 'download a copy of all the data, hand over the admin role and delete the account (you type "Si entiendo").')}</li>
          </ul>
        </Detail>

        <Detail title={t('Mi cuenta', 'My account')}>
          <p>{t('Su nombre, su correo, su papel (familia o cuidadora) y sus avisos: el correo diario, los SMS de alerta y las horas de silencio. Si su nombre está mal, el administrador lo cambia.', 'Your name, email, role (family or caregiver) and notifications: the daily email, alert texts and quiet hours. If your name is wrong, the admin changes it.')}</p>
        </Detail>
      </section>

      <section aria-labelledby="t-faq">
        <h2 id="t-faq">{t('Preguntas frecuentes', 'Frequently asked questions')}</h2>
        <Detail title={t('Alexa no me entiende o no responde', 'Alexa does not understand me or does not answer')}>
          <p>{t('Compruebe que el Echo esté configurado en español de México y que la skill esté vinculada (Familia › Alexa). Diga "Alexa, abre mi cuidadora" y pruebe una frase simple, como "ya tomé mi pastilla".', 'Check that the Echo is set to Mexican Spanish and that the skill is linked (Family › Alexa). Say "Alexa, abre mi cuidadora" and try a simple phrase, like "ya tomé mi pastilla".')}</p>
        </Detail>
        <Detail title={t('La tableta no me oye', 'The tablet does not hear me')}>
          <p>{t('El navegador debe tener permiso para usar el micrófono, y la página debe abrirse por HTTPS. Toque la pantalla una vez al encenderla. En Firefox no funciona el reconocimiento de voz; use Chrome, Edge o Safari.', 'The browser must have permission to use the microphone, and the page must be opened over HTTPS. Tap the screen once when it starts. Voice recognition does not work in Firefox; use Chrome, Edge or Safari.')}</p>
        </Detail>
        <Detail title={t('No llegan los avisos por SMS', 'Text alerts do not arrive')}>
          <p>{t('Los SMS dependen de que Amazon autorice el envío a cada número. Revise en Mi cuenta que su teléfono esté bien escrito (con lada). Mientras tanto, las alertas se ven en Familia › Alertas y el resumen del día llega por correo.', 'Texts depend on Amazon authorizing delivery to each number. Check in My account that your phone is typed correctly (with country code). Meanwhile, alerts show in Family › Alerts and the daily summary arrives by email.')}</p>
        </Detail>
        <Detail title={t('Olvidé mi contraseña', 'I forgot my password')}>
          <p>{t('En la pantalla de inicio de sesión toque "¿Olvidó su contraseña?" y siga los pasos que llegan por correo.', 'On the sign-in screen tap "Forgot your password?" and follow the steps sent by email.')}</p>
        </Detail>
        <Detail title={t('No me llegó la invitación', 'I did not get the invitation')}>
          <p>{t('Revise la carpeta de correo no deseado. Si no está, pida al administrador que vea en Configuración › Equipo si su correo está bien escrito y si aparece como "NO verificado". Cada persona necesita un correo propio.', 'Check your spam folder. If it is not there, ask the admin to look in Settings › Team to see whether your email is typed correctly and whether it shows "NOT verified". Each person needs their own email.')}</p>
        </Detail>
        <Detail title={t('"Ese correo ya está en el equipo"', '"That email is already on the team"')}>
          <p>{t('No pueden repetirse correos dentro del mismo círculo, sin importar mayúsculas. Si la persona ya estuvo y se dio de baja, el mensaje pide reactivarla en lugar de invitarla de nuevo.', 'Emails cannot repeat within the same circle, regardless of capital letters. If the person was already there and was removed, the message asks you to reactivate them instead of inviting again.')}</p>
        </Detail>
        <Detail title={t('"No tiene permiso" para hacer algo', '"You do not have permission" for something')}>
          <p>{t('Ciertas acciones son solo del administrador (equipo, tableta, datos del círculo) y la cuidadora no ve Configuración. Pida a quien administra que lo haga o que le cambie el papel.', 'Some actions are admin-only (team, tablet, circle data) and the caregiver does not see Settings. Ask whoever administers to do it or to change your role.')}</p>
        </Detail>
        <Detail title={t('Quiero el correo o los reportes en inglés', 'I want the email or reports in English')}>
          <p>{t('Use el botón ES·EN de la parte superior para la app y los documentos impresos. El idioma del correo diario se elige por persona en Mi cuenta. La voz de Alexa, la tableta y los SMS siguen en español.', 'Use the ES·EN button at the top for the app and printed documents. The daily email language is chosen per person in My account. Alexa\'s voice, the tablet and texts remain in Spanish.')}</p>
        </Detail>
        <Detail title={t('¿Qué pasa con mis datos?', 'What happens to my data?')}>
          <p>{t('Solo el círculo de cuidado los ve. El administrador puede descargarlos todos o eliminar la cuenta. Al eliminarla se borran los datos y los archivos; los respaldos de las tablas (hasta 35 días) y los registros técnicos caducan solos.', 'Only the care circle sees them. The admin can download everything or delete the account. Deleting removes the data and files; table backups (up to 35 days) and technical logs expire on their own.')}</p>
        </Detail>
      </section>

      <section className="help-contact" aria-labelledby="t-contact">
        <h2 id="t-contact">{t('¿Necesita más ayuda?', 'Need more help?')}</h2>
        <p>
          {t('Escríbanos a ', 'Write to us at ')}
          <a href={`mailto:${SUPPORT_EMAIL}?subject=${subject}`}>{SUPPORT_EMAIL}</a>
          {t('. Cuéntenos qué intentaba hacer y qué pasó.', '. Tell us what you were trying to do and what happened.')}
        </p>
        {!standalone && <p><Link to="/hoy">{lang === 'es' ? 'Volver a Hoy' : 'Back to Today'}</Link></p>}
      </section>
    </Wrap>
  );
}
