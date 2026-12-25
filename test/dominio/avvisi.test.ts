import { describe, expect, it } from 'vitest';
import { avvisi, serveBackup } from '../../src/dominio/avvisi';
import { istante } from '../../src/dominio/tempo';
import type { Confezione, Dati, Medicinale, Terapia } from '../../src/dominio/tipi';
import { confezione, terapia } from './esempi';

const adesso = istante('2026-12-25', '12:00');
const vedi = (confezioni: Confezione[], terapie: Terapia[] = [], altro: Partial<Medicinale> = {}) => {
  const m: Medicinale = { id: 'm', nome: 'X', principio: '', scopo: '', categoria: 'farmaco', note: '', forma: '', unita: 'compresse', contaScorta: true, aic: '', soglia: null, archiviato: false, ...altro };
  const dati: Dati = { profili: [], medicinali: [m], confezioni, terapie, dosi: [] };
  return avvisi(dati, adesso).map((a) => `${a.tipo} ${a.data ?? ''}`.trim());
};
const fissa = terapia({ tipo: 'giornaliera', orari: ['20:00'] });
const bisogno = terapia({ tipo: 'bisogno' });

describe('avvisi', () => {
  it('segnala scadute e in scadenza, non quelle finite o rimosse', () => {
    expect(vedi([confezione('a', '2026-12-24', 1000), confezione('b', '2026-12-30', null), confezione('c', '2027-01-20', 1000)])).toEqual([
      'scaduta 2026-12-24', 'entro7 2026-12-30', 'entro30 2027-01-20',
    ]);
    expect(vedi([confezione('a', '2026-12-24', 0), confezione('b', '2026-12-24', 1000, { rimossa: true })])).toEqual([]);
  });
  it('segnala la scorta che non copre 7 giorni', () => {
    expect(vedi([confezione('a', '2028-01-31', 1000)], [fissa])).toEqual(['scorta 2026-12-26']);
    expect(vedi([confezione('a', '2028-01-31', 1000)], [fissa], { contaScorta: false })).toEqual([]);
  });
  it('al bisogno usa la soglia scelta', () => {
    const c = [confezione('a', '2028-01-31', 2000)];
    expect(vedi(c, [bisogno], { soglia: 2000 })).toEqual(['soglia']);
    expect(vedi(c, [bisogno], { soglia: 1000 })).toEqual([]);
    expect(vedi(c, [{ ...bisogno, a: adesso }], { soglia: 2000 })).toEqual([]);
  });
  it('tace per i medicinali archiviati', () => expect(vedi([confezione('a', '2026-12-24', 1000)], [], { archiviato: true })).toEqual([]));
  it('ricorda il backup dopo 30 giorni o se non è mai stato fatto', () => {
    const giorno = 86_400_000;
    expect(serveBackup(true, null, adesso)).toBe(true);
    expect(serveBackup(false, null, adesso)).toBe(false);
    expect(serveBackup(true, adesso - 29 * giorno, adesso)).toBe(false);
    expect(serveBackup(true, adesso - 30 * giorno, adesso)).toBe(true);
  });
});
