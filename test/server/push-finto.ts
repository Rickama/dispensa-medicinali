/** Il lato telefono di Web Push: chiavi, decifratura (RFC 8291) e verifica della firma (RFC 8292). */
import { generaChiavePush } from '../../src/chiavi';
import { base64url, daBase64url } from '../../src/dominio/base64url';

export const nuovaChiavePush = generaChiavePush;

const testo = (t: string) => new TextEncoder().encode(t);
const unisci = (...p: Uint8Array[]) => Uint8Array.from(p.flatMap((b) => [...b]));

export async function nuovoTelefono() {
  const coppia = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const pubblica = new Uint8Array(await crypto.subtle.exportKey('raw', coppia.publicKey));
  const segreto = crypto.getRandomValues(new Uint8Array(16));
  return {
    coppia,
    pubblica,
    segreto,
    iscrizione: {
      endpoint: 'https://web.push.apple.com/prova',
      p256dh: base64url(pubblica),
      auth: base64url(segreto),
      origine: 'https://armadietto.example',
    },
  };
}

async function hkdf(sale: Uint8Array, chiave: Uint8Array, info: Uint8Array, byte: number) {
  const k = await crypto.subtle.importKey('raw', chiave as BufferSource, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: sale as BufferSource, info: info as BufferSource },
      k,
      byte * 8,
    ),
  );
}

export async function decifra(corpo: ArrayBuffer, telefono: Awaited<ReturnType<typeof nuovoTelefono>>): Promise<string> {
  const b = new Uint8Array(corpo);
  const sale = b.slice(0, 16);
  const fine = 21 + b[20]!;
  const server = b.slice(21, fine);
  const chiaveServer = await crypto.subtle.importKey('raw', server, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const comune = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: chiaveServer }, telefono.coppia.privateKey, 256),
  );
  const ikm = await hkdf(telefono.segreto, comune, unisci(testo('WebPush: info\0'), telefono.pubblica, server), 32);
  const cek = await hkdf(sale, ikm, testo('Content-Encoding: aes128gcm\0'), 16);
  const iv = await hkdf(sale, ikm, testo('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const chiaro = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, b.slice(fine)));
  return new TextDecoder().decode(chiaro.slice(0, chiaro.lastIndexOf(2)));
}

export async function verificaFirma(autorizzazione: string, chiavePrivata: string) {
  const jwt = /t=([\w.-]+)/.exec(autorizzazione)![1]!;
  const [testa, corpo, firma] = jwt.split('.') as [string, string, string];
  const { kty, crv, x, y } = JSON.parse(chiavePrivata) as JsonWebKey;
  const k = await crypto.subtle.importKey('jwk', { kty, crv, x, y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const valida = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    k,
    daBase64url(firma),
    testo(`${testa}.${corpo}`),
  );
  if (!valida) throw new Error('firma non valida');
  return JSON.parse(new TextDecoder().decode(daBase64url(corpo))) as { aud: string; exp: number; sub: string };
}
