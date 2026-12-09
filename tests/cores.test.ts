import { describe, expect, it } from 'vitest';
import { ausenciaRepetida, corDoMotivo, disciplinaDaTurma, semRepetidas } from '../src/lib/cores';
import type { Ausencia, Disciplina } from '../src/lib/types';

describe('cores e repetidas', () => {
  it('cor por motivo, a mesma para o mesmo nome', () => {
    expect(corDoMotivo('Greve')).toBe(corDoMotivo('greve'));
    expect(corDoMotivo('Greve')).not.toBe(corDoMotivo('Doença'));
    expect(corDoMotivo('Consulta médica')).toBe(corDoMotivo('Consulta'));
    expect(corDoMotivo('Exame')).toBe(corDoMotivo('Exame'));
  });
  it('turma escrita de outra forma', () => {
    const d = [{ id: 'a', turma: '12.º M', cor: '#f00' }] as Disciplina[];
    expect(disciplinaDaTurma(d, '12M')?.id).toBe('a');
    expect(disciplinaDaTurma(d, '12C')).toBeUndefined();
  });
  it('repetidas', () => {
    const g = (id: string, extra: Partial<Ausencia> = {}): Ausencia => ({ id, nome: 'Greve', inicio: '2026-12-04', fim: '2026-12-04', ...extra });
    const lista = [g('1'), g('2'), g('3', { disciplinaId: 'x' }), g('4'), g('5', { conta: true })];
    expect(ausenciaRepetida(lista.slice(0, 1), g('9'))?.id).toBe('1');
    expect(ausenciaRepetida([g('1')], g('9', { tempos: 2 }))).toBeUndefined();
    expect(semRepetidas(lista).map((a) => a.id)).toEqual(['1', '3', '5']);
  });
});

import { CORES, corLivre, migrarDiasSemAula } from '../src/lib/types';
import { estadoInicial } from '../src/lib/presets';

describe('cores das disciplinas', () => {
  it('a nova fica com uma cor que ninguém usa', () => {
    expect(corLivre([{ cor: CORES[0] }, { cor: CORES[1] }])).toBe(CORES[2]);
  });
  it('repetidas passam a ser diferentes, a primeira fica', () => {
    const base = { ano: 10, componente: 'tecnologica', tempos: [0, 0, 0, 0, 0, 0, 0], diasSemAula: [], modulos: [{ id: 'm', nome: 'x', quantidade: 1, unidade: 't', tarefas: [] }] };
    const e = { ...estadoInicial(), disciplinas: [
      { ...base, id: 'si', turma: '10M', nome: 'SI', cor: '#5b3f8c' },
      { ...base, id: 'a', turma: '12C', nome: 'AI', cor: '#a0522d' },
      { ...base, id: 'd9b', turma: 'D9B', nome: 'TIC', cor: '#5B3F8C' },
    ] } as never;
    const r = migrarDiasSemAula(e).disciplinas;
    expect(r[0].cor).toBe('#5b3f8c');
    expect(new Set(r.map((d) => d.cor.toLowerCase())).size).toBe(3);
  });
});
