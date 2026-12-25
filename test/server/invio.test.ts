import { expect, it } from 'vitest';
import { endpointAmmesso } from '../../server/invio';
import { chiavePubblica, cifra } from '../../server/webpush';
import { base64url, daBase64url } from '../../src/dominio/base64url';
import { nuovaChiavePush } from './push-finto';

it('accetta solo i servizi push di Apple e di Google', () => {
  expect(endpointAmmesso('https://web.push.apple.com/abc')).toBe(true);
  expect(endpointAmmesso('https://fcm.googleapis.com/fcm/send/abc:def')).toBe(true);
  for (const no of [
    'http://web.push.apple.com/abc',
    'https://web.push.apple.com.example/abc',
    'https://falsopush.apple.com.example/',
    'https://xpush.apple.com/abc',
    'https://a.fcm.googleapis.com/abc',
    'https://storage.googleapis.com/abc',
    'https://web.push.apple.com:8443/abc',
    'https://a@web.push.apple.com/abc',
    'non un indirizzo',
    undefined,
  ]) {
    expect(endpointAmmesso(no), String(no)).toBe(false);
  }
});

it('ricava la chiave pubblica solo da una chiave privata valida', async () => {
  const chiave = await nuovaChiavePush();
  expect(chiavePubblica(chiave)).toMatch(/^B[\w-]{86}$/);
  expect(chiavePubblica(undefined)).toBeNull();
  expect(chiavePubblica('testo a caso')).toBeNull();
  expect(chiavePubblica(JSON.stringify({ ...JSON.parse(chiave), d: undefined }))).toBeNull();
});

it("riproduce l'esempio ufficiale di RFC 8291, appendice A", async () => {
  const pubblica = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const grezza = daBase64url(pubblica);
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: base64url(grezza.slice(1, 33)),
    y: base64url(grezza.slice(33)),
    d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  };
  const p256 = { name: 'ECDH', namedCurve: 'P-256' };
  const coppia = {
    publicKey: await crypto.subtle.importKey('raw', grezza, p256, true, []),
    privateKey: await crypto.subtle.importKey('jwk', jwk, p256, true, ['deriveBits']),
  };
  const telefono = {
    p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
    auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  };
  const corpo = await cifra('When I grow up, I want to be a watermelon', telefono, daBase64url('DGv6ra1nlYgDCS1FRnbzlw'), coppia);
  expect(base64url(corpo)).toBe(
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
  );
});
