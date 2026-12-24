import { base64url } from './dominio/base64url';

/** Genera sul telefono i valori da copiare nei secret di Cloudflare. */

export const casuale = (byte: number) => base64url(crypto.getRandomValues(new Uint8Array(byte)));

export async function generaChiavePush(): Promise<string> {
  const coppia = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const { kty, crv, x, y, d } = await crypto.subtle.exportKey('jwk', coppia.privateKey);
  return JSON.stringify({ kty, crv, x, y, d });
}
