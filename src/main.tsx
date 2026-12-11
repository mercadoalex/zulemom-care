import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18n } from 'aws-amplify/utils';
import { translations } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import './lib/amplify';
import App from './App';
import './index.css';
import './design.css';

I18n.putVocabularies(translations);
I18n.setLanguage('es');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
