/** Web Push con le sole funzioni native: cifratura RFC 8291 (aes128gcm) e firma VAPID RFC 8292. */
import { base64url, daBase64url } from '../src/dominio/base64url';

const P256 = { name: 'ECDH', namedCurve: 'P-256' } as const;
const DIMENSIONE_RECORD = 4096;

const testo = (t: string) => new TextEncoder().encode(t);

function unisci(...parti: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const tutto = new Uint8Array(parti.reduce((n, p) => n + p.length, 0));
  let inizio = 0;
  for (const p of parti) {
    tutto.set(p, inizio);
    inizio += p.length;
  }
  return tutto;
}

async function hkdf(sale: Uint8Array<ArrayBuffer>, segreto: ArrayBuffer, info: Uint8Array<ArrayBuffer>, byte: number) {
  const chiave = await crypto.subtle.importKey('raw', segreto, 'HKDF', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sale, info }, chiave, byte * 8);
}

export interface ChiaviTelefono {
  p256dh: string;
  auth: string;
}

/** Sale e chiavi del messaggio sono casuali; si passano dall'esterno solo per provare l'esempio ufficiale. */
export async function cifra(
  messaggio: string,
  telefono: ChiaviTelefono,
  sale = crypto.getRandomValues(new Uint8Array(16)),
  coppia?: CryptoKeyPair,
): Promise<Uint8Array<ArrayBuffer>> {
  const chiaro = testo(messaggio);
  // Intestazione (86), separatore (1) e codice di autenticazione (16) devono stare in un solo record.
  if (chiaro.length > DIMENSIONE_RECORD - 103) throw new Error('messaggio troppo lungo');

  const mittente = coppia ?? ((await crypto.subtle.generateKey(P256, true, ['deriveBits'])) as CryptoKeyPair);
  const pubblica = new Uint8Array((await crypto.subtle.exportKey('raw', mittente.publicKey)) as ArrayBuffer);
  const pubblicaTelefono = daBase64url(telefono.p256dh);
  const destinatario = await crypto.subtle.importKey('raw', pubblicaTelefono, P256, false, []);
  const algoritmo = { name: 'ECDH', public: destinatario } as unknown as Parameters<SubtleCrypto['deriveBits']>[0];
  const comune = await crypto.subtle.deriveBits(algoritmo, mittente.privateKey, 256);

  const info = unisci(testo('WebPush: info\0'), pubblicaTelefono, pubblica);
  const materiale = await hkdf(daBase64url(telefono.auth), comune, info, 32);
  const [chiave, nonce] = await Promise.all([
    hkdf(sale, materiale, testo('Content-Encoding: aes128gcm\0'), 16),
    hkdf(sale, materiale, testo('Content-Encoding: nonce\0'), 12),
  ]);
  const aes = await crypto.subtle.importKey('raw', chiave, 'AES-GCM', false, ['encrypt']);
  const cifrato = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, unisci(chiaro, new Uint8Array([2])));

  const dimensione = new Uint8Array(4);
  new DataView(dimensione.buffer).setUint32(0, DIMENSIONE_RECORD);
  return unisci(sale, dimensione, new Uint8Array([pubblica.length]), pubblica, new Uint8Array(cifrato));
}

/** Chiave pubblica nel formato richiesto dal browser, ricavata da quella privata. Null se non è valida. */
export function chiavePubblica(jwk: string | undefined): string | null {
  try {
    const { kty, crv, x, y, d } = JSON.parse(jwk ?? '') as JsonWebKey;
    if (kty !== 'EC' || crv !== 'P-256' || !x || !y || !d) return null;
    const grezza = unisci(new Uint8Array([4]), daBase64url(x), daBase64url(y));
    return grezza.length === 65 ? base64url(grezza) : null;
  } catch {
    return null;
  }
}

/** Firma che identifica il server. Apple accetta una validità massima di 24 ore. */
export async function firmaVapid(endpoint: string, contatto: string, chiavePrivata: string, scadeAlle: number): Promise<string> {
  const { kty, crv, x, y, d } = JSON.parse(chiavePrivata) as JsonWebKey;
  const algoritmo = { name: 'ECDSA', namedCurve: 'P-256' };
  const chiave = await crypto.subtle.importKey('jwk', { kty, crv, x, y, d } as JsonWebKey, algoritmo, false, ['sign']);
  const parte = (dati: object) => base64url(testo(JSON.stringify(dati)));
  const daFirmare = `${parte({ typ: 'JWT', alg: 'ES256' })}.${parte({
    aud: new URL(endpoint).origin,
    exp: Math.floor(scadeAlle / 1000),
    sub: contatto,
  })}`;
  const firma = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chiave, testo(daFirmare));
  return `vapid t=${daFirmare}.${base64url(new Uint8Array(firma))}, k=${chiavePubblica(chiavePrivata)}`;
}
