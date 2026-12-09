import { Invitation, Registerer, SessionState, UserAgent } from 'sip.js';
import type { SessionDescriptionHandler } from 'sip.js/lib/platform/web';
import type { SipSettings } from './config';
import type { EndReason, IncomingCallInfo, PhoneClient } from './types';

/**
 * Softphone WebRTC sobre SIP.js que se registra en Asterisk por WSS.
 * TODO(configuración): ver docs/TELEPHONY.md (WSS con certificado de confianza, usuario "tablet",
 * DTLS-SRTP). Sin probar contra un Asterisk real.
 */
export class SipPhoneClient implements PhoneClient {
  private ua?: UserAgent;
  private registerer?: Registerer;
  private current?: Invitation;
  private incoming = new Set<(i: IncomingCallInfo) => void>();
  private ended = new Set<(r: EndReason) => void>();
  private audio = new Audio();
  private answered = false;
  private declined = false;

  private settings: SipSettings;

  constructor(settings: SipSettings) {
    this.settings = settings;
    this.audio.autoplay = true;
  }

  async start() {
    const { wssUrl, domain, user, password } = this.settings;
    const uri = UserAgent.makeURI(`sip:${user}@${domain}`);
    if (!uri) throw new Error('Configuración SIP inválida');
    this.ua = new UserAgent({
      uri,
      authorizationUsername: user,
      authorizationPassword: password,
      transportOptions: { server: wssUrl },
      // Red local: no hace falta STUN/TURN. TODO: si la tableta usa otra red, configurar iceServers.
      sessionDescriptionHandlerFactoryOptions: { peerConnectionConfiguration: { iceServers: [] } },
      delegate: { onInvite: (inv) => this.handleInvite(inv) },
    });
    await this.ua.start();
    this.registerer = new Registerer(this.ua);
    await this.registerer.register();
  }

  async stop() {
    await this.registerer?.unregister().catch(() => undefined);
    await this.ua?.stop();
  }

  private handleInvite(inv: Invitation) {
    if (this.current) {
      void inv.reject({ statusCode: 486 }); // ya hay una llamada
      return;
    }
    this.current = inv;
    this.answered = false;
    this.declined = false;
    inv.stateChange.addListener((state) => {
      if (state === SessionState.Established) this.attachRemoteAudio(inv);
      if (state === SessionState.Terminated) {
        const reason: EndReason = this.answered ? 'hangup' : this.declined ? 'declined' : 'missed';
        this.current = undefined;
        this.audio.srcObject = null;
        this.ended.forEach((cb) => cb(reason));
      }
    });
    const from = inv.remoteIdentity;
    this.incoming.forEach((cb) => cb({ fromNumber: from.uri.user ?? '', displayName: from.displayName || undefined }));
  }

  private attachRemoteAudio(inv: Invitation) {
    const sdh = inv.sessionDescriptionHandler as SessionDescriptionHandler | undefined;
    const stream = new MediaStream();
    sdh?.peerConnection?.getReceivers().forEach((r) => r.track && stream.addTrack(r.track));
    this.audio.srcObject = stream;
    void this.audio.play().catch(() => undefined);
  }

  onIncoming(cb: (i: IncomingCallInfo) => void) {
    this.incoming.add(cb);
    return () => this.incoming.delete(cb);
  }
  onEnded(cb: (r: EndReason) => void) {
    this.ended.add(cb);
    return () => this.ended.delete(cb);
  }

  async answer() {
    this.answered = true;
    await this.current?.accept({
      sessionDescriptionHandlerOptions: {
        // Cancelación de eco y supresión de ruido: críticas con altavoz abierto.
        constraints: { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false },
      },
    });
  }

  async decline() {
    this.declined = true;
    // 603 Decline: Asterisk lo recibe como no contestada y sigue con el desvío del dialplan.
    await this.current?.reject({ statusCode: 603 });
  }

  async hangup() {
    const s = this.current;
    if (!s) return;
    if (s.state === SessionState.Established) await s.bye();
  }
}
