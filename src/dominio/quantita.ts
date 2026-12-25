/** Quantità in millesimi interi: mai decimali nei calcoli. */
const MASSIMO = 999_999_000;

export function leggiQuantita(testo: string, zeroAmmesso = false): number | null {
  const parti = /^(\d{1,6})(?:[.,](\d{1,3}))?$/.exec(testo.trim());
  if (!parti) return null;
  const millesimi = Number(parti[1]) * 1000 + Number((parti[2] ?? '').padEnd(3, '0'));
  return millesimi > MASSIMO || (millesimi === 0 && !zeroAmmesso) ? null : millesimi;
}

const SINGOLARI: Record<string, string> = {
  compresse: 'compressa', capsule: 'capsula', bustine: 'bustina', fiale: 'fiala', gocce: 'goccia', applicazioni: 'applicazione',
};
/** Per esempio "1 compressa" o "0,5 compresse". */
export const conUnita = (millesimi: number, unita: string): string =>
  `${scriviQuantita(millesimi)} ${(millesimi === 1000 && SINGOLARI[unita]) || unita}`;

export function scriviQuantita(millesimi: number): string {
  const decimali = String(millesimi % 1000).padStart(3, '0').replace(/0+$/, '');
  return `${Math.trunc(millesimi / 1000)}${decimali && `,${decimali}`}`;
}
