import { Authenticator } from '@aws-amplify/ui-react';
import Icon, { type IconName } from './Icon';
import { LangSwitch } from './LangProvider';
import { useT } from '../lib/i18n';
import { REVIEWER_ACCOUNTS, REVIEWER_PASSWORD, reviewerFromSearch } from '../lib/reviewer';

/**
 * Inicio de sesión de la app real: panel de marca a la izquierda y el formulario de Amplify a la derecha, con los
 * colores y la tipografía de la marca (ver .auth-* en design.css). Sin "Crear cuenta": una cuenta creada por su cuenta
 * no tiene rol ni acceso a ninguna persona; las cuentas se crean por invitación de la familia.
 */
export default function SignInPage() {
  const { t, lang } = useT();
  // Llegar desde /AmplifyYourIdeas con ?cuenta=family-test (o caregiver-test): el formulario trae la cuenta de prueba puesta.
  const reviewer = reviewerFromSearch(window.location.search);
  const formFields = reviewer
    ? { signIn: { username: { defaultValue: REVIEWER_ACCOUNTS[reviewer].email }, password: { defaultValue: REVIEWER_PASSWORD } } }
    : undefined;
  const points: [IconName, string, string][] = [
    ['checkCircle', t('La cuidadora anota en segundos', 'The caregiver logs in seconds'), t('Tomas, presión, cambios de postura y comidas, con botones grandes.', 'Doses, blood pressure, repositioning and meals, with big buttons.')],
    ['alert', t('La familia se entera cuando importa', 'The family hears when it matters'), t('Avisos por SMS solo si hay que decidir o es urgente, y un resumen cada noche.', 'Text alerts only when a decision is needed or it is urgent, plus a summary every night.')],
    ['shield', t('Privado y responsable', 'Private and responsible'), t('Solo el círculo de cuidado ve los datos. Orienta, no diagnostica.', 'Only the care circle sees the data. It guides; it does not diagnose.')],
  ];
  return (
    <div className="auth-page">
      <aside className="auth-brand" aria-label="Zulemom Care">
        <img className="auth-logo" src="/logo.png" alt="Zulemom Care" />
        <p className="auth-lead">{t('Cuidar juntos a quien nos cuidó.', 'Caring together for those who cared for us.')}</p>
        <ul className="auth-points">
          {points.map(([icon, title, text]) => (
            <li key={title}>
              <Icon name={icon} size={28} />
              <span>
                <strong>{title}</strong>
                {text}
              </span>
            </li>
          ))}
        </ul>
        <p className="auth-credit">
          {t('Aplicación desarrollada con mucho', 'Built with lots of')} <span role="img" aria-label={t('amor', 'love')}>❤️</span> {t('por', 'by')} Alejandro Mercado · mercadoalex[at]gmail.com
        </p>
      </aside>
      <main className="auth-main">
        <LangSwitch className="auth-lang" />
        <Authenticator
          hideSignUp
          formFields={formFields}
          components={{
            SignIn: {
              Header: () => (
                <div className="auth-form-head">
                  <h1>{t('Entrar', 'Sign in')}</h1>
                  <p>{t('Con el correo con el que la familia lo invitó.', 'With the email address the family invited you with.')}</p>
                  {reviewer && (
                    <p className="auth-reviewer" role="note">
                      <strong>{REVIEWER_ACCOUNTS[reviewer][lang]}</strong>. {t('Cuenta compartida con datos de ejemplo, sin permisos de administrador. Solo pulse Entrar.', 'Shared account with sample data, without admin permissions. Just press Sign in.')}
                    </p>
                  )}
                </div>
              ),
              Footer: () => (
                <p className="auth-form-foot">
                  {t('¿Todavía no tiene cuenta? Pídale a la familia que lo invite desde', "Don't have an account yet? Ask the family to invite you from")}{' '}
                  <strong>{t('Configuración › Equipo de cuidado', 'Settings › Care team')}</strong>.
                </p>
              ),
            },
          }}
        />
      </main>
    </div>
  );
}
