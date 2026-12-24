export function base64url(byte: Uint8Array): string {
  return btoa(String.fromCharCode(...byte)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export function daBase64url(testo: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(testo.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
}
