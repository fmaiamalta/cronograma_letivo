import { describe, expect, it } from 'vitest';
import { aulasPorPeriodo, periodosLetivos, planear } from '../src/lib/engine';
import { estadoInicial } from '../src/lib/presets';
import type { Disciplina } from '../src/lib/types';

describe('aulas previstas e dadas por período', () => {
  const cal = { ...estadoInicial().calendario, inicio: '2026-09-14', fimPorAno: { 12: '2027-06-04' },
    interrupcoes: [
      { id: 'n', nome: 'Natal', inicio: '2026-12-16', fim: '2026-12-31' },
      { id: 'c', nome: 'Carnaval', inicio: '2027-02-08', fim: '2027-02-10' },
      { id: 'p', nome: 'Páscoa', inicio: '2027-03-22', fim: '2027-04-02' },
    ], feriados: [] };
  it('três períodos pelas interrupções longas (o Carnaval não divide)', () => {
    expect(periodosLetivos(cal, '2026-09-14', '2027-06-04').map((p) => `${p.nome} ${p.inicio} ${p.fim}`)).toEqual([
      '1.º período 2026-09-14 2026-12-15', '2.º período 2027-01-01 2027-03-19', '3.º período 2027-04-05 2027-06-04',
    ]);
  });
  it('previstas descontam a greve; dadas até hoje', () => {
    const d = { id: 'ai', turma: '12C', nome: 'AI B', ano: 12, ensino: 'secundario', componente: 'especifica', cor: '#000',
      tempos: [1, 0, 0, 0, 2, 0, 0], diasSemAula: [], modulos: [{ id: 'a', nome: '', quantidade: 0, unidade: 't', anual: true, tarefas: [] }] } as Disciplina;
    const greve = [{ id: 'g', nome: 'Greve', inicio: '2026-11-13', fim: '2026-11-13' }]; // sexta: 2 tempos
    const sem = aulasPorPeriodo(planear(d, cal, [], '2026-12-10'), cal, '2026-12-10');
    const com = aulasPorPeriodo(planear(d, cal, [], '2026-12-10', greve), cal, '2026-12-10');
    expect(com[0].previstos).toBe(sem[0].previstos - 2);
    expect(com[0].perdidos).toBe(2);
    expect(com[0].aulasPerdidas).toBe(1);
    expect(com[1].perdidos).toBe(0);
    expect(com[0].dados).toBeLessThanOrEqual(com[0].previstos);
    expect(com[2].dados).toBe(0);
  });
});
