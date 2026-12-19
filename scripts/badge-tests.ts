/** Insignias de la tableta (shared/badges.ts). Se llama desde logic-test.ts. */
import { badgeText, newPhotoCount, unheardVoiceCount } from '../amplify/functions/shared/badges';

type Check = (name: string, ok: boolean, detail?: string) => void;

export function badgeTests(check: Check) {
  const photos = [{ createdAt: '2026-12-19T10:00:00Z' }, { createdAt: '2026-12-19T12:00:00Z' }, { createdAt: '2026-12-18T09:00:00Z' }];
  check('insignia: fotos nuevas desde la última vez', newPhotoCount(photos, '2026-12-19T11:00:00Z') === 1);
  check('insignia: sin marca previa no avisa del archivo entero', newPhotoCount(photos, null) === 0);
  check('insignia: ninguna foto nueva', newPhotoCount(photos, '2026-12-20T00:00:00Z') === 0);
  check('insignia: voces sin escuchar (playCount 0, vacío o nulo)', unheardVoiceCount([{ playCount: 0 }, { playCount: null }, {}, { playCount: 2 }]) === 3);
  check('insignia: el texto', badgeText(0) === '' && badgeText(1) === '1' && badgeText(9) === '9' && badgeText(10) === '9+' && badgeText(-3) === '' && badgeText(NaN) === '');
}
