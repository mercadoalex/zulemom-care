import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18n } from 'aws-amplify/utils';
import { translations } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import './lib/amplify';
import App from './App';
import LangProvider from './components/LangProvider';
import ConfirmProvider from './components/ConfirmProvider';
import './index.css';
import './design.css';

I18n.putVocabularies(translations);
I18n.setLanguage('es');
// Términos propios en español (Amplify trae "Email").
I18n.putVocabularies({ en: { 'Sign In': 'Sign in' }, es: { Email: 'Correo', 'Enter your Email': 'Escriba su correo', 'Enter your email': 'Escriba su correo' } });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LangProvider>
      <ConfirmProvider>
        <App />
      </ConfirmProvider>
    </LangProvider>
  </StrictMode>,
);
