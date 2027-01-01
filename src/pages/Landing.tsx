import { useT } from '../lib/i18n';
import { LangSwitch } from '../components/LangProvider';

/** Enlaces que se completan al publicar. Mientras estén vacíos, el enlace no se muestra (nunca un enlace roto). */
export const VIDEO_URL = '';
export const ARTICLE_URL = '';
const REPO_URL = 'https://github.com/mercadoalex/zulemom-care';

/**
 * /AmplifyYourIdeas: la página de entrada para quien evalúa. Un solo camino principal (el demo, que no pide cuenta) y,
 * debajo, lo demás. Se abre sin iniciar sesión (App.tsx la saca del Authenticator).
 */
export default function Landing() {
  const { t } = useT();
  const links: { href: string; label: string }[] = [
    ...(VIDEO_URL ? [{ href: VIDEO_URL, label: t('Video (menos de 3 minutos)', 'Video (under 3 minutes)') }] : []),
    ...(ARTICLE_URL ? [{ href: ARTICLE_URL, label: t('Artículo en Builder Center', 'Article on Builder Center') }] : []),
    { href: REPO_URL, label: t('Código en GitHub (Apache-2.0)', 'Code on GitHub (Apache-2.0)') },
    { href: `${REPO_URL}#readme`, label: t('README, con la guía para quien evalúa', 'README, with the reviewer guide') },
    { href: '/ayuda', label: t('Ayuda y cómo comenzar', 'Help and getting started') },
    { href: '/privacidad', label: t('Aviso de privacidad', 'Privacy notice') },
  ];
  return (
    <main className="landing" aria-labelledby="t-landing">
      <p className="landing-top"><LangSwitch /></p>
      <img className="landing-logo" src="/logo.png" alt="Zulemom Care" />
      <h1 id="t-landing" className="sr-only">Zulemom Care</h1>
      <p className="landing-lead">{t('Cuidar juntos a quien nos cuidó.', 'Caring together for those who cared for us.')}</p>
      <p className="landing-tag">{t('Hecho para el AWS Amplify Your Ideas Competition · #social-good', 'Built for the AWS Amplify Your Ideas Competition · #social-good')}</p>

      <p>
        {t(
          'Mi mamá tiene 86 años, glaucoma y diabetes, y ya no se levanta de la cama. Esta app permite que la cuidadora anote en segundos, que la familia vea el día completo desde cualquier lugar, y que ella tenga una tableta y una skill de Alexa hechas para alguien que casi no ve.',
          'My mother is 86, with glaucoma and diabetes, and no longer gets out of bed. This app lets her caregiver log care in seconds, lets the family see the whole day from anywhere, and gives her a tablet and an Alexa skill made for someone who can barely see.',
        )}
      </p>

      <div className="landing-ctas">
        <a className="landing-cta" href="/?cuenta=family-test">
          {t('Entrar como familiar', 'Sign in as family')}
          <small>{t('Ver el día completo, alertas e historial', 'See the whole day, alerts and history')}</small>
        </a>
        <a className="landing-cta" href="/?cuenta=caregiver-test">
          {t('Entrar como cuidadora', 'Sign in as caregiver')}
          <small>{t('Anotar tomas, posturas y comidas', 'Log doses, repositioning and meals')}</small>
        </a>
      </div>
      <p className="landing-note">
        {t(
          'Sin crear cuenta: el formulario ya trae la cuenta de prueba, solo pulse Entrar. Son cuentas compartidas, con datos de ejemplo y sin permisos de administrador.',
          'No sign-up: the form already has the test account filled in, just press Sign in. They are shared accounts with sample data and no admin permissions.',
        )}
      </p>

      <h2>{t('Qué verás', 'What you will see')}</h2>
      <ul>
        <li>{t('Su tableta: letra gigante, la pregunta de la pastilla y "Necesito ayuda".', 'Her tablet: giant type, the pill question and "I need help".')}</li>
        <li>{t('La cuidadora: lo que toca ahora, con la foto de cada medicina.', 'The caregiver: what is due now, with a photo of each medication.')}</li>
        <li>{t('La familia: el día completo, alertas solo cuando hay que decidir y el historial de cambios.', 'The family: the whole day, alerts only when a decision is needed, and the change history.')}</li>
        <li>{t('Y cuando llega el momento, dar de baja con una copia de su información y un memorial para recordarla.', 'And when the time comes, removing her with a copy of her information and a memorial to remember her.')}</li>
      </ul>
      <p className="landing-note">
        {t(
          'Es la app real, en AWS (Amplify, AppSync, DynamoDB, Lambda y más). Los datos de ejemplo son inventados, y las cuentas de prueba no mandan SMS ni correos. Con una familia cuesta centavos al mes.',
          'This is the real app, on AWS (Amplify, AppSync, DynamoDB, Lambda and more). The sample data is made up, and the test accounts do not send texts or emails. With one family it costs cents a month.',
        )}
      </p>

      <h2>{t('Enlaces', 'Links')}</h2>
      <ul className="landing-links">
        {links.map((l) => (
          <li key={l.href}><a href={l.href}>{l.label}</a></li>
        ))}
      </ul>

      <h2>{t('Qué hace falta en casa', 'What you need at home')}</h2>
      <p>
        {t(
          'Un aparato con Alexa (Echo Dot, Pop o Show) configurado en español de México: la voz habla en español, porque se hizo para mi mamá. La app en sí es totalmente bilingüe. Además, una tableta o cualquier aparato con navegador para su pantalla. Google Assistant y Siri no funcionan.',
          'An Alexa device (Echo Dot, Pop or Show) set to Mexican Spanish: the voice speaks Spanish, because it was built for my mother. The app itself is fully bilingual. You also need a tablet or any device with a browser for her screen. Google Assistant and Siri do not work.',
        )}
      </p>
    </main>
  );
}
