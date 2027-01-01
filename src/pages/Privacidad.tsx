import type { ReactNode } from 'react';
import { useT } from '../lib/i18n';
import { LangSwitch } from '../components/LangProvider';
import { SUPPORT_EMAIL } from './Ayuda';

/** Fecha de la última revisión del texto. Cámbiela cada vez que cambie algo de lo que dice. */
const UPDATED = { es: '1 de enero de 2027', en: 'January 1, 2027' };

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`p-${id}`}>
      <h2 id={`p-${id}`}>{title}</h2>
      {children}
    </section>
  );
}

/**
 * /privacidad: el aviso de privacidad, sin iniciar sesión. Dice lo que la app HACE con los datos (lo revisado contra el código
 * el 1 de enero de 2027). Es una versión preliminar: antes de ofrecer Zulemom Care como servicio a otras familias falta que
 * una persona abogada la revise y que se completen el nombre legal y el domicilio de quien es responsable.
 */
export default function Privacidad({ standalone = false }: { standalone?: boolean }) {
  const { t, lang } = useT();
  const Wrap = standalone ? 'main' : 'section';
  return (
    <Wrap className="help" aria-labelledby="t-priv">
      {standalone && (
        <p className="help-top">
          <a href="/">← {t('Entrar a la app', 'Open the app')}</a> <LangSwitch />
        </p>
      )}
      <h1 id="t-priv">{t('Aviso de privacidad', 'Privacy notice')}</h1>
      <p className="phone-note" role="note">
        <strong>{t('Versión preliminar.', 'Preliminary version.')}</strong>{' '}
        {t(
          `Actualizado el ${UPDATED.es}. Zulemom Care es hoy un proyecto personal, hecho para cuidar a una persona de la familia. Este texto cuenta con claridad qué datos guarda y qué hace con ellos. Antes de ofrecerse como servicio a otras familias, falta que lo revise una persona abogada y completar el nombre legal y el domicilio de quien es responsable. No es asesoría legal.`,
          `Updated ${UPDATED.en}. Zulemom Care is today a personal project, built to care for someone in the family. This text explains clearly what data it keeps and what it does with it. Before it is offered as a service to other families, a lawyer still needs to review it and the legal name and address of the person responsible must be completed. It is not legal advice.`,
        )}
      </p>

      <Section id="quien" title={t('Quién es responsable', 'Who is responsible')}>
        <p>
          {t('Alejandro Mercado, creador del proyecto. Para cualquier duda o solicitud sobre sus datos: ', 'Alejandro Mercado, creator of the project. For any question or request about your data: ')}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
        </p>
        <p className="cfg-hint">{t('Domicilio: por completar antes de ofrecerse como servicio.', 'Address: to be completed before it is offered as a service.')}</p>
      </Section>

      <Section id="datos" title={t('Qué datos se guardan', 'What data is kept')}>
        <ul>
          <li><strong>{t('De la persona que se cuida:', 'About the person being cared for:')}</strong> {t('nombre, año de nacimiento, padecimientos, alergias, médico y contactos de emergencia; medicinas y horarios; lo que se anota cada día (tomas, comidas, líquidos, posturas, aseo, ánimo, visitas); presión arterial y peso; fotos, mensajes de voz, noticias, libros y rutinas de tele.', 'name, birth year, conditions, allergies, doctor and emergency contacts; medications and schedules; what is logged each day (doses, meals, fluids, positions, hygiene, mood, visits); blood pressure and weight; photos, voice messages, news, books and TV routines.')}</li>
          <li><strong>{t('Del equipo de cuidado:', 'About the care team:')}</strong> {t('nombre, correo, teléfono, papel (familia o cuidadora), horario y preferencias de aviso.', 'name, email, phone, role (family or caregiver), schedule and notification preferences.')}</li>
          <li><strong>{t('De quien entra a la app:', 'About who signs in:')}</strong> {t('correo y contraseña (la contraseña la guarda el servicio de cuentas de AWS, no el proyecto).', 'email and password (the password is kept by the AWS accounts service, not by the project).')}</li>
          <li><strong>{t('Técnicos:', 'Technical:')}</strong> {t('registros del funcionamiento de cada función (1 mes) para encontrar errores.', 'logs of how each function runs (1 month) to find errors.')}</li>
        </ul>
        <p>
          <strong>{t('Son datos sensibles (de salud).', 'This is sensitive data (health).')}</strong>{' '}
          {t(
            'Quien registra a una persona declara que cuenta con su autorización, o con la de quien legalmente la representa, para guardar estos datos y para que la familia y la cuidadora los vean.',
            'Whoever registers a person declares that they have her authorization, or that of her legal representative, to keep this data and to let the family and the caregiver see it.',
          )}
        </p>
      </Section>

      <Section id="para" title={t('Para qué se usan', 'What it is used for')}>
        <ul>
          <li>{t('Cuidar: recordar medicinas, avisar a la familia cuando algo requiere atención, mostrar el día completo y preparar reportes (por ejemplo, el de la consulta médica).', 'Caring: reminding about medications, alerting the family when something needs attention, showing the whole day and preparing reports (for example, the one for the doctor).')}</li>
          <li>{t('Un resumen diario escrito con inteligencia artificial (Amazon Bedrock) y la lectura de la foto de una receta. Según la documentación de AWS, Bedrock no comparte lo que recibe con los proveedores de los modelos ni lo usa para entrenarlos.', 'A daily summary written with artificial intelligence (Amazon Bedrock) and reading a prescription photo. According to AWS documentation, Bedrock does not share what it receives with the model providers nor use it to train them.')}</li>
          <li>{t('Hablar con la persona: voz sintética (Amazon Polly) y la skill de Alexa.', 'Talking with the person: synthetic voice (Amazon Polly) and the Alexa skill.')}</li>
          <li>{t('Mandar correos (invitaciones y el resumen diario) y mensajes de texto de alerta.', 'Sending emails (invitations and the daily summary) and alert text messages.')}</li>
        </ul>
        <p>
          <strong>{t('No se venden ni se ceden los datos, no hay publicidad y no se arman perfiles comerciales.', 'The data is not sold or handed over, there is no advertising and no commercial profiling.')}</strong>{' '}
          {t('No se analizan los datos de todas las familias juntos. Si un día se hiciera, sería solo con datos sin nombres y avisándolo aquí antes.', 'The data of all families is not analyzed together. If that ever happened, it would be only with data without names and announced here first.')}
        </p>
      </Section>

      <Section id="quienes" title={t('Quién puede verlos', 'Who can see it')}>
        <ul>
          <li>{t('Solo el círculo de cuidado: la familia (con un administrador por círculo), la cuidadora y la tableta de la persona. Cada quien ve lo que su papel permite.', 'Only the care circle: the family (with one admin per circle), the caregiver and the person\'s tablet. Each sees what their role allows.')}</li>
          <li>{t('La persona responsable del proyecto tiene acceso técnico a la cuenta de AWS donde se guarda todo, y solo lo usa para mantener el servicio. Desde la app no hay ninguna cuenta que vea los datos de todas las familias.', 'The person responsible for the project has technical access to the AWS account where everything is kept, and uses it only to maintain the service. There is no account in the app that sees the data of all families.')}</li>
        </ul>
      </Section>

      <Section id="terceros" title={t('Con quién se procesan', 'Who processes it')}>
        <p>{t('Para funcionar, el servicio usa a estos terceros. Se procesan en su nombre, no para sus propios fines:', 'To work, the service uses these third parties. They process it on our behalf, not for their own purposes:')}</p>
        <ul>
          <li><strong>Amazon Web Services</strong>: {t('alojamiento, base de datos, archivos, cuentas de acceso, correo, mensajes de texto, voz sintética e inteligencia artificial. Todo en la región de Virginia del Norte, EE. UU.', 'hosting, database, files, sign-in accounts, email, text messages, synthetic voice and artificial intelligence. All in the N. Virginia region, USA.')}</li>
          <li><strong>Amazon Alexa</strong>: {t('si se usa la skill, Amazon procesa lo que se dice al Echo según sus propias condiciones.', 'if the skill is used, Amazon processes what is said to the Echo under its own terms.')}</li>
          <li><strong>{t('El navegador de la tableta', 'The tablet\'s browser')}</strong>: {t('el reconocimiento de voz del botón "Hablar" lo hace el navegador (Chrome, Safari…), que puede enviar el audio a su proveedor para transcribirlo.', 'the speech recognition behind the "Speak" button is done by the browser (Chrome, Safari…), which may send the audio to its provider to transcribe it.')}</li>
          <li><strong>{t('Monitoreo técnico', 'Technical monitoring')}</strong>: {t('en prueba, recibe solo registros técnicos de una función que no incluye datos personales.', 'in testing, receives only technical logs of one function that does not include personal data.')}</li>
        </ul>
        <p className="cfg-hint">{t('Guardar los datos en EE. UU. es una transferencia internacional. Al usar el servicio, quien administra la cuenta la acepta.', 'Keeping the data in the USA is an international transfer. By using the service, the account administrator accepts it.')}</p>
      </Section>

      <Section id="micro" title={t('Micrófono, fotos y ubicación', 'Microphone, photos and location')}>
        <ul>
          <li>{t('El micrófono de la tableta solo se usa cuando se toca "Hablar" o cuando la tableta hace una pregunta y espera la respuesta (por ejemplo, la de la pastilla). Para el audiolibro, la tableta mide el volumen del cuarto unos segundos para saber si algo sonó: solo calcula un número, no graba ni envía audio.', 'The tablet\'s microphone is only used when "Speak" is tapped or when the tablet asks a question and waits for the answer (for example, the pill one). For the audiobook, the tablet measures the room volume for a few seconds to know whether something played: it only computes a number, it does not record or send audio.')}</li>
          <li>{t('Las fotos pierden su ubicación GPS antes de subirse. La app no usa la ubicación.', 'Photos lose their GPS location before upload. The app does not use location.')}</li>
          <li>{t('No hay anuncios ni rastreadores. El navegador guarda solo lo necesario para funcionar: el idioma, la persona elegida y la sesión de la tableta.', 'There are no ads or trackers. The browser keeps only what is needed to work: the language, the selected person and the tablet\'s session.')}</li>
        </ul>
      </Section>

      <Section id="memorial" title={t('El memorial', 'The memorial')}>
        <p>
          {t(
            'Un memorial se crea solo si la familia lo decide al dar de baja a una persona. Si se comparte con un enlace, cualquiera que lo tenga puede verlo sin cuenta: muestra el nombre, las fotos y las palabras que la familia eligió. No aparece en buscadores y el enlace se puede apagar en cualquier momento. Al encender una vela, la persona puede escribir, si quiere, su nombre y desde dónde la enciende, como al dar el pésame. Eso, con la fecha y la hora, solo lo ve la familia, nunca quien abre el enlace. No guardamos su correo, su dirección IP ni su ubicación en la app. Su navegador guarda un número al azar; Zulemom guarda solo un código anónimo sacado de ese número, para contar una vela por día.',
            'A memorial is created only if the family decides to when removing a person. If it is shared with a link, anyone who has it can see it without an account: it shows the name, photos and words the family chose. It does not appear in search engines and the link can be turned off at any time. When lighting a candle, the person may write, if they wish, their name and where they are lighting it from, as when offering condolences. That, with the date and time, is seen only by the family, never by whoever opens the link. We do not keep their email, IP address or location in the app. Their browser keeps a random number; Zulemom keeps only an anonymous code derived from it, to count one candle per day.',
          )}
        </p>
      </Section>

      <Section id="tiempo" title={t('Cuánto tiempo se guardan', 'How long it is kept')}>
        <ul>
          <li>{t('Mientras exista la cuenta. Al dar de baja a una persona se borra todo lo suyo (menos el memorial, si se creó). Al eliminar la cuenta se borra todo.', 'While the account exists. When a person is removed, everything about her is deleted (except the memorial, if created). When the account is deleted, everything is deleted.')}</li>
          <li>{t('El historial de cambios conserva una línea de la baja (el nombre, el motivo y la nota opcional, si se escribió) mientras exista el círculo.', 'The change history keeps one line about the removal (the name, the reason and the optional note, if one was written) while the circle exists.')}</li>
          <li>{t('Después de borrar, quedan por un tiempo: copias de seguridad de la base de datos (hasta 35 días), registros técnicos (1 mes), fotos de recetas (30 días) y frases de voz guardadas para no repetirlas (30 días).', 'After deleting, these remain for a while: database backups (up to 35 days), technical logs (1 month), prescription photos (30 days) and voice phrases stored to avoid repeating them (30 days).')}</li>
        </ul>
      </Section>

      <Section id="derechos" title={t('Sus derechos (acceso, rectificación, cancelación y oposición)', 'Your rights (access, rectification, cancellation and objection)')}>
        <ul>
          <li>{t('Acceso: descargue una copia de todos los datos en Configuración › Administrador.', 'Access: download a copy of all the data in Settings › Admin.')}</li>
          <li>{t('Rectificación: edite los datos desde la app (persona, medicinas, equipo).', 'Rectification: edit the data from the app (person, medications, team).')}</li>
          <li>{t('Cancelación: dé de baja a una persona o elimine la cuenta, desde Configuración.', 'Cancellation: remove a person or delete the account, from Settings.')}</li>
          <li>{t('Oposición, o si algo de esto no le funciona: escríbanos a ', 'Objection, or if any of this does not work for you: write to us at ')}<a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</li>
        </ul>
        <p>{t('Una persona a quien cuidan, o quien la represente, puede pedir cualquiera de estas cosas.', 'A person being cared for, or her representative, can ask for any of these things.')}</p>
      </Section>

      <Section id="otros" title={t('Menores y cambios', 'Minors and changes')}>
        <p>{t('Zulemom Care no está dirigida a menores de edad. Si este aviso cambia, se actualizará esta página y su fecha.', 'Zulemom Care is not directed at minors. If this notice changes, this page and its date will be updated.')}</p>
      </Section>

      <p className="cfg-hint">{lang === 'es' ? 'Volver a ' : 'Back to '}<a href="/ayuda">{t('Ayuda', 'Help')}</a>.</p>
    </Wrap>
  );
}
