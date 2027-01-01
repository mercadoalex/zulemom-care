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
      <nav className="help-index" aria-label={t('Contenido de la ayuda', 'Help contents')}>
        <span>{t('Ir a:', 'Jump to:')}</span>
        <a href="#t-need">{t('Antes de empezar', 'Before you start')}</a>
        <a href="#t-first">{t('Primeros pasos', 'First steps')}</a>
        <a href="#t-detail">{t('Cada pantalla', 'Each screen')}</a>
        <a href="#audiolibros">{t('Audiolibros', 'Audiobooks')}</a>
        <a href="#memorial">{t('El memorial', 'The memorial')}</a>
        <a href="#t-faq">{t('Preguntas frecuentes', 'FAQ')}</a>
      </nav>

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
            <img
              className="help-echo"
              src="/echo-dot.png"
              alt={t('Un Echo Dot (tercera generación) con su anillo de luz azul', 'An Echo Dot (3rd generation) with its blue light ring')}
              width={240}
              height={160}
              onError={(e) => {
                // Mientras no esté la foto real, se usa el dibujo.
                e.currentTarget.onerror = null;
                e.currentTarget.src = '/echo-dot.svg';
              }}
            />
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
          <dd>{t('Noticias, cuidadora y respaldo, alertas, fotos y voces, entretenimiento (Audible, libros libres, tele y rutinas), teléfono, Alexa, memoriales e historial.', 'News, caregiver and backup, alerts, photos and voices, entertainment (Audible, free books, TV and routines), phone, Alexa, memorials and history.')}</dd>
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
            <li><strong>{t('Entretenimiento', 'Entertainment')}</strong>: {t('tarjetas para entrar a cada parte. Audible: el librero con los libros que ya tiene en su biblioteca, el libro actual y la prueba en el Echo (ver "Audiolibros" más abajo). Libros libres: libros gratuitos con su avance guardado. Tele y rutinas: qué le gusta ver y las frases para pedírselo a Alexa a su hora.', 'cards to enter each part. Audible: the bookshelf with the books already in your library, the current book and the Echo test (see "Audiobooks" below). Free books: free books with her progress saved. TV and routines: what she likes to watch and the phrases to ask Alexa at the right time.')}</li>
            <li><strong>{t('Teléfono', 'Phone')}</strong>: {t('aquí se guardan los contactos que podrán llamarle. Las llamadas todavía no están disponibles: contestar el teléfono con la voz en la tableta es un prototipo que aún no se ha probado con una línea real. Guardar los contactos desde ahora no cuesta nada: quedan listos para cuando se active.', 'this is where the contacts who will be able to call her are saved. Calls are not available yet: answering the phone by voice on the tablet is a prototype that has not been tested on a real line. Saving the contacts now costs nothing: they will be ready when it is turned on.')}</li>
            <li><strong>{t('Memoriales', 'Memorials')}</strong>: {t('aparece solo cuando la familia ha creado un memorial (ver "El memorial" más abajo).', 'it only appears once the family has created a memorial (see "The memorial" below).')}</li>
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

      <section id="audiolibros" aria-labelledby="t-audio">
        <h2 id="t-audio">{t('Audiolibros de Audible por la tableta', 'Audible audiobooks through the tablet')}</h2>
        <p>
          {t(
            'Audible no permite que otra aplicación lea su biblioteca ni inicie un libro, así que Zulemom no se conecta a Audible ni guarda su cuenta. Lo que hace es otra cosa: la tableta, que está junto a la cama, le dice la orden en voz alta al Echo que está a su lado ("Alexa, reproduce … de Audible") y el Echo la obedece con su propia cuenta y su propia biblioteca.',
            'Audible does not let another app read your library or start a book, so Zulemom does not connect to Audible or store your account. It does something else: the tablet, next to the bed, says the command out loud to the Echo beside it ("Alexa, play … from Audible") and the Echo obeys with its own account and library.',
          )}
        </p>
        <Detail title={t('Antes de empezar (importante)', 'Before you start (important)')}>
          <ul>
            <li>{t('El libro debe estar ya en la biblioteca de Audible: comprado, o incluido en su plan Audible Premium Plus, con el plan activo. Zulemom no puede comprobarlo: si el libro no está, Alexa dirá que no lo encuentra o podría ofrecer comprarlo.', 'The book must already be in the Audible library: purchased, or included in your Audible Premium Plus plan, with the plan active. Zulemom cannot check this: if the book is not there, Alexa will say it cannot find it or might offer to buy it.')}</li>
            <li>{t('Audible y el Echo deben ser de la misma cuenta de Amazon (el mismo correo), y Audible debe estar vinculado en la app de Alexa.', 'Audible and the Echo must belong to the same Amazon account (the same email), and Audible must be linked in the Alexa app.')}</li>
            <li>{t('Desactive las compras por voz en la app de Alexa (o ponga un código de confirmación que ella no conozca), por si Alexa ofrece comprar un libro.', 'Turn off voice purchases in the Alexa app (or set a confirmation code she does not know), in case Alexa offers to buy a book.')}</li>
            <li>{t('Debe haber un solo Echo en el cuarto: otro cercano también obedecería la orden.', 'There should be only one Echo in the room: another nearby one would obey the command too.')}</li>
          </ul>
        </Detail>
        <Detail title={t('Paso a paso', 'Step by step')}>
          <ol>
            <li>{t('Entre a Familia › Entretenimiento › Audible y toque "Agregar al librero".', 'Go to Family › Entertainment › Audible and tap "Add to the shelf".')}</li>
            <li>{t('Escriba el título exactamente como aparece en Audible (el autor, la descripción y el enlace son opcionales) y marque la casilla que confirma que el libro ya está en su biblioteca.', 'Type the title exactly as it appears in Audible (author, description and link are optional) and tick the box that confirms the book is already in your library.')}</li>
            <li>{t('Toque "Probar en el Echo": diga la frase que aparece frente al Echo de ella y responda "Sí, sonó" o "No sonó". Queda anotado quién lo probó y cuándo.', 'Tap "Test on the Echo": say the phrase shown in front of her Echo and answer "Yes, it played" or "It did not play". Who tested it and when is recorded.')}</li>
            <li>{t('Toque "Marcar como actual": es el libro que la tableta le pide al Echo. Solo hay uno por persona.', 'Tap "Set as current": it is the book the tablet asks the Echo for. There is only one per person.')}</li>
            <li>{t('En la tableta aparecen "Mi audiolibro" y "Pausar audiolibro". También puede decir "pon mi audiolibro" o "pausa el audiolibro".', 'On the tablet, "My audiobook" and "Pause audiobook" appear. She can also say "pon mi audiolibro" or "pausa el audiolibro".')}</li>
            <li>{t('Cuando termine el libro, marque el siguiente como actual.', 'When the book ends, set the next one as current.')}</li>
          </ol>
        </Detail>
        <Detail title={t('Para que funcione bien', 'To make it work well')}>
          <ul>
            <li>{t('La tableta cerca del Echo (como a un metro), con el volumen medio o alto y la pantalla encendida. Mejor enchufada y sin apagado automático.', 'The tablet close to the Echo (about a meter), with medium or high volume and the screen on. Better plugged in and without automatic sleep.')}</li>
            <li>{t('El título de un libro de Audible no puede contener la palabra "Alexa": la tableta lo diría y el Echo lo tomaría como una orden.', 'The title of an Audible book cannot contain the word "Alexa": the tablet would say it and the Echo would take it as a command.')}</li>
            <li>{t('Después de la orden, la tableta escucha unos segundos el volumen del cuarto (no graba ni envía audio). Si no sube, avisa que no pudo confirmar. Dice "se oyó audio", no "sonó el libro": una televisión encendida podría confundirla.', 'After the command, the tablet listens to the room volume for a few seconds (it does not record or send audio). If it does not go up, it says it could not confirm. It means "audio was heard", not "the book played": a TV could fool it.')}</li>
            <li>{t('Solo funciona con lo que se pide desde la tableta. Si ella le habla directo al Echo, Zulemom no se entera.', 'It only works for what is asked from the tablet. If she talks to the Echo directly, Zulemom does not know.')}</li>
          </ul>
        </Detail>
      </section>

      <section id="memorial" aria-labelledby="t-memorial">
        <h2 id="t-memorial">{t('El memorial: un lugar para recordar', 'The memorial: a place to remember')}</h2>
        <p>
          {t(
            'Cuando una persona a la que cuidaban ya no está, dar de baja su cuenta no tiene por qué ser un borrado frío. Zulemom ofrece crear un memorial: un lugar tranquilo, sin símbolos religiosos, para sus fotos, unas palabras de la familia y los mensajes de quienes la quisieron. Es para cualquier creencia o ninguna.',
            'When someone you cared for is gone, closing her account does not have to be a cold deletion. Zulemom offers to create a memorial: a quiet place, with no religious symbols, for her photos, a few words from the family and messages from the people who loved her. It is for any belief or none.',
          )}
        </p>
        <Detail title={t('Cómo se crea', 'How to create it')}>
          <ol>
            <li>{t('Entre a Configuración › Personas (solo el administrador) y toque "Dar de baja" en esa persona.', 'Go to Settings › People (admin only) and tap "Remove" on that person.')}</li>
            <li>{t('Elija el motivo "Falleció". Entonces Zulemom ofrece crear el memorial; es opcional.', 'Choose the reason "She passed away". Zulemom then offers to create the memorial; it is optional.')}</li>
            <li>{t('Elija las fotos (hasta 12) y escriba unas palabras (hasta 1,500 caracteres). El memorial se crea antes de la baja porque la baja borra todo lo demás, y antes de borrar se puede descargar una copia de su información.', 'Pick the photos (up to 12) and write a few words (up to 1,500 characters). The memorial is created before the removal because the removal deletes everything else, and before deleting you can download a copy of her information.')}</li>
          </ol>
          <p>{t('También se puede dar de baja a la última persona: el círculo conserva el equipo, el historial y los memoriales, y se puede registrar a otra persona en el mismo círculo.', 'The last person can also be removed: the circle keeps the team, the history and the memorials, and another person can be registered in the same circle.')}</p>
        </Detail>
        <Detail title={t('Qué contiene y quién lo ve', 'What it contains and who sees it')}>
          <ul>
            <li>{t('Sus fotos y las palabras de la familia. Cualquier miembro de la familia puede dejar un mensaje (hasta 500 caracteres).', 'Her photos and the family\'s words. Any family member can leave a message (up to 500 characters).')}</li>
            <li>{t('Se puede compartir con un enlace que solo conoce quien lo recibe. No aparece en buscadores. El enlace se puede apagar en cualquier momento.', 'It can be shared with a link only the recipient knows. It does not appear in search engines. The link can be turned off at any time.')}</li>
            <li>{t('Quien abre el enlace puede encender una vela al día, un gesto de compañía sin cuenta ni datos personales.', 'Anyone who opens the link can light one candle a day, a gesture of company with no account or personal data.')}</li>
            <li>{t('Cuando existe un memorial aparece la sección "Memoriales" en Familia. Solo el administrador puede borrarlo.', 'Once a memorial exists, a "Memorials" section appears in Family. Only the admin can delete it.')}</li>
          </ul>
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
        <Detail title={t('El audiolibro no suena', 'The audiobook does not play')}>
          <p>{t('Revise esto en orden: 1) el libro está en la biblioteca de Audible (comprado o de su plan activo); 2) el título está escrito exactamente como en Audible; 3) el Echo y Audible son de la misma cuenta de Amazon y Audible está vinculado en la app de Alexa; 4) la tableta está cerca del Echo, con volumen medio o alto; 5) el Echo está encendido y con internet. Pruebe también con "Probar en el Echo", diciendo la frase usted frente al Echo: si así suena, el problema es el volumen o la distancia de la tableta.', 'Check this in order: 1) the book is in the Audible library (purchased or in your active plan); 2) the title is typed exactly as in Audible; 3) the Echo and Audible belong to the same Amazon account and Audible is linked in the Alexa app; 4) the tablet is near the Echo, at medium or high volume; 5) the Echo is on and online. Also try "Test on the Echo", saying the phrase yourself in front of the Echo: if it plays that way, the problem is the tablet\'s volume or distance.')}</p>
        </Detail>
        <Detail title={t('¿Zulemom puede ver en qué parte del libro va?', 'Can Zulemom see how far along the book is?')}>
          <p>{t('No. Audible no permite que otra aplicación lea su biblioteca ni el avance. Zulemom solo sabe lo que usted le anotó y lo que la tableta le pidió al Echo.', 'No. Audible does not let another app read your library or progress. Zulemom only knows what you noted and what the tablet asked the Echo.')}</p>
        </Detail>
        <Detail title={t('Dice que las llamadas no están disponibles', 'It says calls are not available')}>
          <p>{t('Contestar el teléfono con la voz en la tableta es un prototipo y todavía no se ha probado con una línea real, por eso está apagado. No hay nada que arreglar de su lado: puede guardar los contactos desde ahora y quedarán listos cuando se active.', 'Answering the phone by voice on the tablet is a prototype and has not been tested on a real line yet, so it is turned off. There is nothing to fix on your side: you can save the contacts now and they will be ready when it is turned on.')}</p>
        </Detail>
        <Detail title={t('No encuentro el memorial', 'I cannot find the memorial')}>
          <p>{t('El memorial no existe hasta que se crea, y se crea al dar de baja a una persona por fallecimiento (ver "El memorial" arriba). Cuando existe, aparece en Familia › Memoriales.', 'The memorial does not exist until it is created, and it is created when removing a person who passed away (see "The memorial" above). Once it exists, it appears in Family › Memorials.')}</p>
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
        <p><a href="/privacidad">{t('Aviso de privacidad', 'Privacy notice')}</a>: {t('qué datos se guardan, para qué y cómo pedir que se borren.', 'what data is kept, what for and how to ask for it to be deleted.')}</p>
        {!standalone && <p><Link to="/hoy">{lang === 'es' ? 'Volver a Hoy' : 'Back to Today'}</Link></p>}
      </section>
    </Wrap>
  );
}
