export type IncomingCallInfo = {
  /** Número tal como llega en el CallerID (sin normalizar). Vacío si es oculto. */
  fromNumber: string;
  displayName?: string;
};

export type EndReason = 'hangup' | 'declined' | 'missed' | 'failed';

/** Contrato que usa la interfaz. Hay dos implementaciones: SIP.js (real) y simulada. */
export interface PhoneClient {
  /** Conecta con Asterisk y se registra. Debe llamarse tras un toque del usuario (micrófono). */
  start(): Promise<void>;
  stop(): Promise<void>;
  /** Registra el manejador de llamada entrante. Devuelve cómo cancelarlo. */
  onIncoming(cb: (info: IncomingCallInfo) => void): () => void;
  /** Se dispara cuando la llamada termina (por cualquier lado). */
  onEnded(cb: (reason: EndReason) => void): () => void;
  answer(): Promise<void>;
  /** Rechaza: Asterisk la desvía al teléfono normal o al buzón. */
  decline(): Promise<void>;
  hangup(): Promise<void>;
}
