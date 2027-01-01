/**
 * Demo-mode Data client. `models` is the in-memory engine (memoryModels.ts). The custom operations
 * run the REAL Lambda logic where it exists:
 *   - voiceBrain      -> amplify/functions/voice-brain/logic.ts (respond)
 *   - resolveCaller,
 *     logCall         -> amplify/functions/phone-bridge/logic.ts (phoneBridge)
 *   - saveNotificationPrefs -> amplify/functions/notification-prefs/logic.ts
 *   - familyPhotos, addFamilyPhoto, addFamilyVoice, removeFamilyPhoto -> amplify/functions/media-url/logic.ts, with photos kept in the browser
 *   - saveElder, saveMedication, saveMember, saveNews, savePhoneContact, saveBackupContact, saveBookSuggestion, saveTvRoutine, saveCoverage, transferAdmin, renameMe -> amplify/functions/circle-write/logic.ts
 *   - removeElder -> amplify/functions/remove-elder/logic.ts (files kept in the browser are left in place)
 *   - inviteCareMember -> amplify/functions/invite-member/logic.ts, with Cognito in memory (the demo people already
 *                        have accounts) and the email not sent
 *   - every new Alert -> amplify/functions/alert-notifier/logic.ts, with the SMS simulated (the Alert DynamoDB stream)
 * and are mocked where they need an AWS service:
 *   - speak           -> error, so the UI falls back to the browser's speechSynthesis (es-MX)
 *   - voiceUrl        -> bundled placeholder clips or recordings kept in the browser
 *   - searchFreeBooks,
 *     addFreeBook     -> bundled LibriVox catalog (librivox.ts)
 *   - parsePrescription, dailySummary -> error: they need Bedrock
 * It does NOT enforce AppSync authorization (field-level rules); the UI hides what a role cannot do.
 */
import { phoneBridge } from '../../amplify/functions/phone-bridge/logic';
import { escalateHelp, notifyAlert } from '../../amplify/functions/alert-notifier/logic';
import { saveNotificationPrefs } from '../../amplify/functions/notification-prefs/logic';
import { markVerified, renameMe, saveBackupContact, saveBookSuggestion, markBookTested, setCurrentBook, saveCoverage, saveElder, saveMedication, saveMember, saveNews, savePhoneContact, saveTvRoutine, transferAdmin } from '../../amplify/functions/circle-write/logic';
import { respond } from '../../amplify/functions/voice-brain/logic';
import { deactivateCareMember, deleteCareMember, inviteCareMember, makeTempPassword, type CognitoPort } from '../../amplify/functions/invite-member/logic';
import { mediaUrl } from '../../amplify/functions/media-url/logic';
import { unlinkTablet } from '../../amplify/functions/tablet-link/logic';
import { removeElderFromCircle } from '../../amplify/functions/remove-elder/logic';
import type { DataClient } from '../lib/client';
import { LIBRIVOX_DEMO } from './librivox';
import type { createMemoryModels } from './memoryModels';
import { DEMO_USERS } from './seed';

type Store = ReturnType<typeof createMemoryModels>;
type Identity = { sub: string; username: string };
type Q = DataClient['queries'];
type M = DataClient['mutations'];
type Args<F> = F extends (args: infer A, ...rest: never[]) => unknown ? NonNullable<A> : never;

const fail = (message: string) => ({ data: null, errors: [{ message }] });
async function wrap<T>(work: () => Promise<T>) {
  try {
    return { data: await work(), errors: undefined };
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
}

/** Cognito in memory for demo mode: the demo people already have accounts; anyone else gets a new one. */
function createDemoCognito(): CognitoPort {
  const users = new Map<string, { username: string; sub: string; status: string }>(
    Object.values(DEMO_USERS).map((u) => [u.email, { username: u.username, sub: u.sub, status: 'CONFIRMED' }]),
  );
  return {
    findByEmail: async (email) => users.get(email) ?? null,
    create: async (email) => {
      const u = { username: email.split('@')[0], sub: `demo-${crypto.randomUUID()}`, status: 'FORCE_CHANGE_PASSWORD' };
      users.set(email, u);
      return u;
    },
    setTempPassword: async () => {},
    addToGroup: async () => {},
  };
}
const demoCognito = createDemoCognito();

export function createDemoClient(store: Store, deps: { identity: () => Identity; audioUrl: (s3Key: string) => Promise<string>; copyFile?: (from: string, to: string) => Promise<void>; appUrl?: string }): DataClient {
  // `self` is the full client, passed to the real logic so it reads and writes the same store.
  const self = {} as DataClient;
  // The browser keeps the files (see DemoRoot): signing is a lookup and deleting is a no-op.
  // Demo: la foto está guardada como data URL; se revisa igual que en S3 (tamaño y que sea JPEG).
  const inspectObject = async (key: string) => {
    const url = await deps.audioUrl(key);
    if (!url.startsWith('data:')) return null;
    const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    return { size: bytes.length, head: bytes.slice(0, 16) };
  };
  const media = { signUrl: deps.audioUrl, deleteObject: async () => {}, inspectObject, copyObject: deps.copyFile };
  const event = <A>(fieldName: string, args: A) => ({ arguments: args, identity: deps.identity(), info: { fieldName } }) as never;

  const queries = {
    speak: async () => fail('Polly no está disponible en modo demo'),
    voiceUrl: (args: Args<Q['voiceUrl']>) =>
      wrap(async () => {
        const { data: voice } = await self.models.FamilyVoice.get({ id: args.voiceId });
        if (!voice) throw new Error('Mensaje no encontrado');
        return deps.audioUrl(voice.s3Key);
      }),
    resolveCaller: (args: Args<Q['resolveCaller']>) => wrap(() => phoneBridge(self, event('resolveCaller', args))),
    familyPhotos: (args: Args<Q['familyPhotos']>) => wrap(() => mediaUrl(self, media, event('familyPhotos', args))),
    medicationPhotos: (args: Args<Q['medicationPhotos']>) => wrap(() => mediaUrl(self, media, event('medicationPhotos', args))),
    elderPhoto: (args: Args<Q['elderPhoto']>) => wrap(() => mediaUrl(self, media, event('elderPhoto', args))),
    memorialView: (args: Args<Q['memorialView']>) => wrap(() => mediaUrl(self, media, event('memorialView', args))),
    searchFreeBooks: (args: Args<Q['searchFreeBooks']>) =>
      wrap(async () => {
        const q = args.query.trim().toLowerCase();
        return LIBRIVOX_DEMO.filter((b) => q.length >= 3 && `${b.title} ${b.author}`.toLowerCase().includes(q)).map(({ chapters: _c, ...b }) => b);
      }),
  };

  const mutations = {
    voiceBrain: (args: Args<M['voiceBrain']>) =>
      wrap(() => respond(self, event('voiceBrain', args), { signAudioUrl: deps.audioUrl })),
    saveNotificationPrefs: (args: Args<M['saveNotificationPrefs']>) => wrap(() => saveNotificationPrefs(self, event('saveNotificationPrefs', args))),
    saveElder: (args: Args<M['saveElder']>) => wrap(() => saveElder(self, event('saveElder', args))),
    saveMedication: (args: Args<M['saveMedication']>) => wrap(() => saveMedication(self, event('saveMedication', args))),
    saveNews: (args: Args<M['saveNews']>) => wrap(() => saveNews(self, event('saveNews', args))),
    savePhoneContact: (args: Args<M['savePhoneContact']>) => wrap(() => savePhoneContact(self, event('savePhoneContact', args))),
    saveBackupContact: (args: Args<M['saveBackupContact']>) => wrap(() => saveBackupContact(self, event('saveBackupContact', args))),
    saveCoverage: (args: Args<M['saveCoverage']>) => wrap(() => saveCoverage(self, event('saveCoverage', args))),
    saveBookSuggestion: (args: Args<M['saveBookSuggestion']>) => wrap(() => saveBookSuggestion(self, event('saveBookSuggestion', args))),
    markBookTested: (args: Args<M['markBookTested']>) => wrap(() => markBookTested(self, event('markBookTested', args))),
    setCurrentBook: (args: Args<M['setCurrentBook']>) => wrap(() => setCurrentBook(self, event('setCurrentBook', args))),
    saveTvRoutine: (args: Args<M['saveTvRoutine']>) => wrap(() => saveTvRoutine(self, event('saveTvRoutine', args))),
    deleteCircle: async () => fail('En la demo no se puede eliminar la cuenta.'),
    transferAdmin: (args: Args<M['transferAdmin']>) => wrap(() => transferAdmin(self, event('transferAdmin', args))),
    saveMember: (args: Args<M['saveMember']>) => wrap(() => saveMember(self, event('saveMember', args))),
    markVerified: () => wrap(() => markVerified(self, event('markVerified', {}))),
    renameMe: (args: Args<M['renameMe']>) => wrap(() => renameMe(self, event('renameMe', args))),
    removeElder: (args: Args<M['removeElder']>) => wrap(() => removeElderFromCircle(self, media, event('removeElder', args))),
    addFamilyPhoto: (args: Args<M['addFamilyPhoto']>) => wrap(() => mediaUrl(self, media, event('addFamilyPhoto', args))),
    addFamilyVoice: (args: Args<M['addFamilyVoice']>) => wrap(() => mediaUrl(self, media, event('addFamilyVoice', args))),
    removeFamilyPhoto: (args: Args<M['removeFamilyPhoto']>) => wrap(() => mediaUrl(self, media, event('removeFamilyPhoto', args))),
    removeFamilyVoice: (args: Args<M['removeFamilyVoice']>) => wrap(() => mediaUrl(self, media, event('removeFamilyVoice', args))),
    setMedicationPhoto: (args: Args<M['setMedicationPhoto']>) => wrap(() => mediaUrl(self, media, event('setMedicationPhoto', args))),
    unlinkTablet: (args: Args<M['unlinkTablet']>) => wrap(() => unlinkTablet(self, { cognito: { createDevice: async () => ({ username: 'x', sub: 'x' }), addToTabletGroup: async () => {}, deleteUser: async () => {} }, password: () => 'x' }, event('unlinkTablet', args))),
    buildMemorial: (args: Args<M['buildMemorial']>) => wrap(() => mediaUrl(self, media, event('buildMemorial', args))),
    setMemorialShared: (args: Args<M['setMemorialShared']>) => wrap(() => mediaUrl(self, media, event('setMemorialShared', args))),
    editMemorial: (args: Args<M['editMemorial']>) => wrap(() => mediaUrl(self, media, event('editMemorial', args))),
    removeMemorial: (args: Args<M['removeMemorial']>) => wrap(() => mediaUrl(self, media, event('removeMemorial', args))),
    addMemorialTribute: (args: Args<M['addMemorialTribute']>) => wrap(() => mediaUrl(self, media, event('addMemorialTribute', args))),
    pinMemorialTribute: (args: Args<M['pinMemorialTribute']>) => wrap(() => mediaUrl(self, media, event('pinMemorialTribute', args))),
    removeMemorialTribute: (args: Args<M['removeMemorialTribute']>) => wrap(() => mediaUrl(self, media, event('removeMemorialTribute', args))),
    setElderPhoto: (args: Args<M['setElderPhoto']>) => wrap(() => mediaUrl(self, media, event('setElderPhoto', args))),
    removeElderPhoto: (args: Args<M['removeElderPhoto']>) => wrap(() => mediaUrl(self, media, event('removeElderPhoto', args))),
    removeMedicationPhoto: (args: Args<M['removeMedicationPhoto']>) => wrap(() => mediaUrl(self, media, event('removeMedicationPhoto', args))),
    logCall: (args: Args<M['logCall']>) => wrap(() => phoneBridge(self, event('logCall', args))),
    addFreeBook: (args: Args<M['addFreeBook']>) =>
      wrap(async () => {
        const book = LIBRIVOX_DEMO.find((b) => b.id === args.librivoxId);
        const { data: elder } = await self.models.Elder.get({ id: args.elderId });
        if (!book || !elder) throw new Error('Libro o persona no encontrados');
        const { data } = await self.models.BookProgress.create({
          careCircleId: elder.careCircleId,
          elderId: elder.id,
          source: 'LIBRIVOX',
          externalId: book.id,
          title: book.title,
          author: book.author,
          chapterTitles: book.chapters.map((c) => c.title),
          chapterUrls: book.chapters.map((c) => c.url),
          chapterIndex: 0,
          offsetMs: 0,
          completed: false,
          familyMembers: elder.familyMembers,
          caregiverMembers: elder.caregiverMembers,
        });
        return { id: data?.id, title: book.title, chapters: book.chapters.length };
      }),
    parsePrescription: async () => fail('Leer recetas requiere AWS (Bedrock); no está disponible en modo demo.'),
    deactivateCareMember: (args: Args<M['deactivateCareMember']>) => wrap(() => deactivateCareMember(self, event('deactivateCareMember', args))),
    removeCareMember: (args: Args<M['removeCareMember']>) => wrap(() => deleteCareMember(self, event('removeCareMember', args))),
    inviteCareMember: (args: Args<M['inviteCareMember']>) =>
      wrap(() => inviteCareMember(self, { cognito: demoCognito, tempPassword: () => makeTempPassword((n) => Math.floor(Math.random() * n)), appUrl: deps.appUrl, sendEmail: async () => {} }, event('inviteCareMember', args))),
  };

  const generations = {
    dailySummary: async () => fail('El resumen con IA requiere AWS (Bedrock); no está disponible en modo demo.'),
  };

  // Stand-in for the DynamoDB Stream on the Alert table: each new Alert runs the real alert-notifier logic, with the
  // SMS "sent" to the NotificationLog as SIMULATED. Fire and forget, like a stream trigger.
  const models = new Proxy(store.models as DataClient['models'], {
    get(target, name: string) {
      const model = (target as never as Record<string, Record<string, unknown>>)[name];
      if (name !== 'Alert') return model;
      return new Proxy(model, {
        get: (m, method: string) =>
          method === 'create'
            ? async (input: unknown) => {
                const res = await (m.create as (i: unknown) => Promise<{ data?: { id: string } | null }>)(input);
                const id = res.data?.id;
                if (id) {
                  // "Necesito algo": en el demo la revisión de "nadie contestó" corre al minuto, no a los 5.
                  const demoDeps = { mode: 'SIMULATED' as const, appUrl: deps.appUrl, sendSms: async () => undefined, scheduleEscalation: async (alertId: string) => void setTimeout(() => void escalateHelp(self, alertId, { ...demoDeps, scheduleEscalation: undefined }), 60_000) };
                  void notifyAlert(self, id, demoDeps).catch((e) => console.error('alert-notifier (demo)', e));
                }
                return res;
              }
            : m[method],
      });
    },
  });
  Object.assign(self, { models, queries, mutations, generations });
  return self;
}
