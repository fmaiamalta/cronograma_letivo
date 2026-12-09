import { describe, expect, it } from 'vitest';
import { aulasNasAtividades, juntarADisciplina, passarADisciplina } from '../src/lib/horario';
import { estadoInicial } from '../src/lib/presets';
import type { Atividade, Estado } from '../src/lib/types';

const at = (nome: string, dia: number, inicio: string, fim: string, sala?: string): Atividade => ({ id: `${nome}${dia}${inicio}`, nome, dia, inicio, fim, sala });

describe('passar atividades a disciplina', () => {
  const e: Estado = {
    ...estadoInicial(),
    disciplinas: [{ id: 'si', turma: '10.º M', nome: 'Sistemas de Informação', ano: 10, componente: 'tecnologica', cor: '#000', tempos: [0, 0, 0, 0, 0, 0, 0], diasSemAula: [], modulos: [] }],
    atividades: [
      at('Aplicações Informáticas B · 12C', 1, '10:25', '11:15', 'C005'),
      at('Equipa TIC', 1, '11:25', '12:15'),
      at('Aplicações Informáticas B · 12C', 3, '08:15', '09:05', 'C005'),
      at('Aplicações Informáticas B · 12C', 3, '09:15', '10:05', 'C005'),
      at('Tecnologias da Informação e da Comunicação · 10M', 0, '10:25', '11:15', 'F103'),
      at('Tecnologias da Informação e da Comunicação · D9A', 3, '10:25', '11:15', 'E001'),
    ],
  };
  it('agrupa as aulas e deixa as outras atividades', () => {
    expect(aulasNasAtividades(e).map((g) => `${g.turma}|${g.titulo}|${g.n}`)).toEqual([
      '12C|Aplicações Informáticas B|3', '10M|Tecnologias da Informação e da Comunicação|1', 'D9A|Tecnologias da Informação e da Comunicação|1',
    ]);
  });
  it('cria a disciplina com as aulas seguidas juntas', () => {
    const r = passarADisciplina(e, 'Aplicações Informáticas B · 12C');
    const d = r.disciplinas[1];
    expect([d.turma, d.ano, d.ensino]).toEqual(['12C', 12, 'secundario']);
    expect(d.modulos.map((m) => m.anual)).toEqual([true]);
    expect(d.aulas?.map((a) => `${a.dia} ${a.inicio} ${a.tempos} ${a.sala}`)).toEqual(['1 10:25 1 C005', '3 08:15 2 C005']);
    expect(r.atividades?.map((a) => a.nome)).toEqual(['Equipa TIC', 'Tecnologias da Informação e da Comunicação · 10M', 'Tecnologias da Informação e da Comunicação · D9A']);
    expect(passarADisciplina(e, 'Tecnologias da Informação e da Comunicação · 10M').disciplinas[1].ensino).toBe('profissional');
    expect(passarADisciplina(e, 'Tecnologias da Informação e da Comunicação · D9A').disciplinas[1]).toMatchObject({ ano: 9, ensino: 'basico' });
  });
});

describe('juntar atividades a uma disciplina', () => {
  it('acrescenta as aulas sem repetir as que já lá estão', () => {
    const e: Estado = {
      ...estadoInicial(),
      disciplinas: [{ id: 'si', turma: '10M', nome: 'Sistemas de Informação', ano: 10, componente: 'tecnologica', cor: '#000', tempos: [0, 0, 0, 2, 0, 0, 0], diasSemAula: [], modulos: [], aulas: [{ id: 'x', dia: 3, inicio: '10:25', tempos: 2 }] }],
      atividades: [
        at('Tecnologias da Informação e da Comunicação · 10M', 0, '10:25', '11:15', 'F103'),
        at('Tecnologias da Informação e da Comunicação · 10M', 0, '11:25', '12:15', 'F103'),
        at('Tecnologias da Informação e da Comunicação · 10M', 3, '10:25', '11:15'),
        at('Equipa TIC', 1, '11:25', '12:15'),
      ],
    };
    const r = juntarADisciplina(e, 'Tecnologias da Informação e da Comunicação · 10M', 'si');
    expect(r.disciplinas).toHaveLength(1);
    expect(r.disciplinas[0].aulas?.map((a) => `${a.dia} ${a.inicio} ${a.tempos}`)).toEqual(['0 10:25 2', '3 10:25 2']);
    expect(r.disciplinas[0].tempos).toEqual([2, 0, 0, 2, 0, 0, 0]);
    expect(r.atividades?.map((a) => a.nome)).toEqual(['Equipa TIC']);
  });
});
