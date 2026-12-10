/**
 * Demo-mode Data client. `models` is the in-memory engine (memoryModels.ts). The custom operations
 * run the REAL Lambda logic where it exists:
 *   - voiceBrain      -> amplify/functions/voice-brain/logic.ts (respond)
 *   - resolveCaller,
 *     logCall         -> amplify/functions/phone-bridge/logic.ts (phoneBridge)
 * and are mocked where they need an AWS service:
 *   - speak           -> error, so the UI falls back to the browser's speechSynthesis (es-MX)
 *   - voiceUrl        -> bundled placeholder clips or recordings kept in the browser
 *   - searchFreeBooks,
 *     addFreeBook     -> bundled LibriVox catalog (librivox.ts)
 *   - parsePrescription, dailySummary -> error: they need Bedrock
 * It does NOT enforce AppSync authorization (field-level rules); the UI hides what a role cannot do.
 */
import { phoneBridge } from '../../amplify/functions/phone-bridge/logic';
import { respond } from '../../amplify/functions/voice-brain/logic';
import type { DataClient } from '../lib/client';
import { LIBRIVOX_DEMO } from './librivox';
import type { createMemoryModels } from './memoryModels';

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

export function createDemoClient(store: Store, deps: { identity: () => Identity; audioUrl: (s3Key: string) => Promise<string> }): DataClient {
  // `self` is the full client, passed to the real logic so it reads and writes the same store.
  const self = {} as DataClient;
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
    searchFreeBooks: (args: Args<Q['searchFreeBooks']>) =>
      wrap(async () => {
        const q = args.query.trim().toLowerCase();
        return LIBRIVOX_DEMO.filter((b) => q.length >= 3 && `${b.title} ${b.author}`.toLowerCase().includes(q)).map(({ chapters: _c, ...b }) => b);
      }),
  };

  const mutations = {
    voiceBrain: (args: Args<M['voiceBrain']>) =>
      wrap(() => respond(self, event('voiceBrain', args), { signAudioUrl: deps.audioUrl })),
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
    // STUB: en AWS crearía el usuario de Cognito y lo agregaría al círculo (ver el TODO del handler real).
    inviteCareMember: async (args: Args<M['inviteCareMember']>) =>
      wrap(async () => {
        const { data: member } = await self.models.CareMember.get({ id: args.memberId });
        if (!member) throw new Error('Miembro no encontrado');
        return {
          status: 'STUB',
          memberId: args.memberId,
          message: `Invitación simulada para ${member.displayName}. El flujo real con Cognito (AdminCreateUser, AdminAddUserToGroup y agregar el sub a las listas de miembros) está pendiente.`,
        };
      }),
  };

  const generations = {
    dailySummary: async () => fail('El resumen con IA requiere AWS (Bedrock); no está disponible en modo demo.'),
  };

  // Like AppSync's ownerDefinedIn('owner'): the creator's identity is saved as the owner of a preference.
  const models = new Proxy(store.models as DataClient['models'], {
    get(target, name: string) {
      const model = (target as never as Record<string, Record<string, unknown>>)[name];
      if (name !== 'NotificationPreference') return model;
      return new Proxy(model, {
        get: (m, method: string) =>
          method === 'create'
            ? (input: Record<string, unknown>) => (m.create as (i: unknown) => unknown)({ owner: `${deps.identity().sub}::${deps.identity().username}`, ...input })
            : m[method],
      });
    },
  });
  Object.assign(self, { models, queries, mutations, generations });
  return self;
}
