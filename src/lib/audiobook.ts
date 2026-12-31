import { commandText, type AudiobookCommand } from '../../amplify/functions/shared/alexa-command';
import { listenAround, type SoundVerdict } from './roomSound';
import { speakAlexaCommand } from './voice';

/**
 * La tableta le pide al Echo (en voz alta) que reproduzca o pause el libro actual de Audible. Para "reproducir" escucha el
 * cuarto unos segundos y devuelve si se oyó audio. Si no puede hablar, lanza el error.
 */
export async function runAudiobookCommand(kind: AudiobookCommand, title?: string): Promise<SoundVerdict> {
  const text = commandText(kind, title);
  if (kind === 'pause') {
    await speakAlexaCommand(text);
    return 'unknown';
  }
  return listenAround(() => speakAlexaCommand(text));
}
