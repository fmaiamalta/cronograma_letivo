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
