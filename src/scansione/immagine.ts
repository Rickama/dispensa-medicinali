/**
 * Prepara una foto alla lettura del testo: toglie ombre e luce diseguale confrontando ogni punto con ciò che ha intorno.
 * Con `rilievo` conta la differenza in entrambi i versi, così luci e ombre di una scritta impressa diventano nere tutte e due.
 */
export function ripulisci({ data, width: l, height: a }: ImageData, rilievo: boolean): Uint8ClampedArray<ArrayBuffer> {
  const grigi = new Float64Array(l * a);
  for (let i = 0; i < grigi.length; i++) grigi[i] = data[4 * i]! * 0.3 + data[4 * i + 1]! * 0.59 + data[4 * i + 2]! * 0.11;
  // Una media stretta unisce i puntini e toglie la grana, una larga dà lo sfondo.
  const fine = media(grigi, l, a, Math.max(1, Math.round(a / 120)));
  const scarto = media(grigi, l, a, Math.round(a / 6)).map((s, i) => fine[i]! - s);
  if (rilievo) for (let i = 0; i < scarto.length; i++) scarto[i] = -Math.abs(scarto[i]!);
  const forza = 2.5 * Math.sqrt(scarto.reduce((s, x) => s + x * x, 0) / scarto.length) || 1;
  const uscita = new Uint8ClampedArray(4 * l * a);
  for (let i = 0; i < scarto.length; i++) uscita.fill(rilievo ? 255 + (scarto[i]! / forza) * 255 : 128 + (scarto[i]! / forza) * 128, 4 * i, 4 * i + 3).fill(255, 4 * i + 3, 4 * i + 4);
  return uscita;
}

/** Media dei punti entro `r`, con le somme progressive: il costo non dipende da `r`. */
function media(v: Float64Array, l: number, a: number, r: number): Float64Array {
  const s = new Float64Array((l + 1) * (a + 1));
  for (let y = 0; y < a; y++) for (let x = 0; x < l; x++) s[(y + 1) * (l + 1) + x + 1] = v[y * l + x]! + s[y * (l + 1) + x + 1]! + s[(y + 1) * (l + 1) + x]! - s[y * (l + 1) + x]!;
  return v.map((_, i) => {
    const x = i % l;
    const y = (i - x) / l;
    const [x0, x1, y0, y1] = [Math.max(0, x - r), Math.min(l, x + r + 1), Math.max(0, y - r) * (l + 1), Math.min(a, y + r + 1) * (l + 1)];
    return (s[y1 + x1]! - s[y0 + x1]! - s[y1 + x0]! + s[y0 + x0]!) / ((x1 - x0) * ((y1 - y0) / (l + 1)));
  });
}
