import type { EndReason, IncomingCallInfo, PhoneClient } from './types';

/**
 * Teléfono simulado para probar la pantalla sin Asterisk. Con VITE_PHONE_MOCK=true,
 * en la consola del navegador: window.simulateCall('5512345678')
 */
export class MockPhoneClient implements PhoneClient {
  private incoming = new Set<(i: IncomingCallInfo) => void>();
  private ended = new Set<(r: EndReason) => void>();
  private active = false;

  async start() {
    (window as unknown as { simulateCall: (n?: string) => void }).simulateCall = (n = '5512345678') => {
      this.incoming.forEach((cb) => cb({ fromNumber: n }));
    };
  }
  async stop() {}
  onIncoming(cb: (i: IncomingCallInfo) => void) {
    this.incoming.add(cb);
    return () => this.incoming.delete(cb);
  }
  onEnded(cb: (r: EndReason) => void) {
    this.ended.add(cb);
    return () => this.ended.delete(cb);
  }
  async answer() {
    this.active = true;
  }
  async decline() {
    this.ended.forEach((cb) => cb('declined'));
  }
  async hangup() {
    if (this.active) this.ended.forEach((cb) => cb('hangup'));
    this.active = false;
  }
}
