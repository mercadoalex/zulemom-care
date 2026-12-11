import { Authenticator } from '@aws-amplify/ui-react';
import Icon, { type IconName } from './Icon';

const POINTS: [IconName, string, string][] = [
  ['checkCircle', 'La cuidadora anota en segundos', 'Tomas, presión, cambios de postura y comidas, con botones grandes.'],
  ['alert', 'La familia se entera cuando importa', 'Avisos por SMS solo si hay que decidir o es urgente, y un resumen cada noche.'],
  ['shield', 'Privado y responsable', 'Solo el círculo de cuidado ve los datos. Orienta, no diagnostica.'],
];

/**
 * Inicio de sesión de la app real: panel de marca a la izquierda y el formulario de Amplify a la derecha, con los
 * colores y la tipografía de la marca (ver .auth-* en design.css). Sin "Crear cuenta": una cuenta creada por su cuenta
 * no tiene rol ni acceso a ninguna persona; las cuentas se crean por invitación de la familia.
 */
export default function SignInPage() {
  return (
    <div className="auth-page">
      <aside className="auth-brand" aria-label="Zulemom Care">
        <img className="auth-logo" src="/logo-dark.svg" alt="Zulemom Care" />
        <p className="auth-lead">Cuidar juntos a quien nos cuidó.</p>
        <ul className="auth-points">
          {POINTS.map(([icon, title, text]) => (
            <li key={title}>
              <Icon name={icon} size={28} />
              <span>
                <strong>{title}</strong>
                {text}
              </span>
            </li>
          ))}
        </ul>
        <p className="auth-credit">Aplicación desarrollada con mucho <span role="img" aria-label="amor">❤️</span> por Alejandro Mercado · mercadoalex[at]gmail.com</p>
      </aside>
      <main className="auth-main">
        <Authenticator
          hideSignUp
          components={{
            SignIn: {
              Header: () => (
                <div className="auth-form-head">
                  <h1>Entrar</h1>
                  <p>Con el correo con el que la familia lo invitó.</p>
                </div>
              ),
              Footer: () => (
                <p className="auth-form-foot">
                  ¿Todavía no tiene cuenta? Pídale a la familia que lo invite desde <strong>Configuración › Equipo de cuidado</strong>.
                </p>
              ),
            },
          }}
        />
      </main>
    </div>
  );
}
