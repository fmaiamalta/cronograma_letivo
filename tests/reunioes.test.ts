import { describe, expect, it } from 'vitest';
import { lerReunioes } from '../src/lib/reunioes';

const turmas = ['10M', '12M', '10.º D', '9A'];
const resumo = (r: { data: string; hora?: string; turma?: string; titulo: string; local?: string }) =>
  `${r.data} ${r.hora ?? '--:--'} ${r.turma} ${r.titulo}${r.local ? ` (${r.local})` : ''}`;

describe('calendário de reuniões da escola', () => {
  it('tabela com uma linha por reunião (data, hora, turma, sala)', () => {
    const linhas = [
      'CONSELHOS DE TURMA DE AVALIAÇÃO – 1.º PERÍODO',
      'Data Hora Turma Sala',
      '15/12/2026 14:30 10.º M Sala F103',
      '15/12/2026 15:30 11.º C Sala C005',
      '16/12/2026 9h00 12.º M Sala F106',
      '16/12/2026 10h30 10.º D Sala D005',
    ];
    expect(lerReunioes(linhas, turmas, 2026).map(resumo)).toEqual([
      '2026-12-15 14:30 10M Conselho de turma de avaliação (Sala F103)',
      '2026-12-16 09:00 12M Conselho de turma de avaliação (Sala F106)',
      '2026-12-16 10:30 10.º D Conselho de turma de avaliação (Sala D005)',
    ]);
  });

  it('data como cabeçalho e várias turmas por linha', () => {
    const linhas = [
      'Conselhos de turma intercalares',
      '4 de novembro',
      '14h00 – 10M    15h00 – 11C    16h00 – 12M',
      '5 de novembro (quinta-feira)',
      '17h00 – 9.º A',
    ];
    expect(lerReunioes(linhas, turmas, 2026).map(resumo)).toEqual([
      '2026-11-04 14:00 10M Conselho de turma intercalar',
      '2026-11-04 16:00 12M Conselho de turma intercalar',
      '2026-11-05 17:00 9A Conselho de turma intercalar',
    ]);
  });

  it('janeiro em diante é no ano seguinte; turmas que não estão na app ficam de fora', () => {
    const linhas = ['Reunião intercalar 2.º período', '20/01 18:00 10M', '20/01 18:00 8B'];
    expect(lerReunioes(linhas, turmas, 2026).map(resumo)).toEqual(['2027-01-20 18:00 10M Reunião']);
  });

  it('não confunde "10M" com "110M" nem "10MM"', () => {
    expect(lerReunioes(['15/12 14:00 110M', '15/12 15:00 10MM'], turmas, 2026)).toEqual([]);
  });
});

describe('tabela da escola com células unidas (Data | Hora | Ano/Turma | Sala)', async () => {
  const { readFileSync } = await import('node:fs');
  const { lerReunioesDocumento } = await import('../src/lib/reunioes');
  const paginas = JSON.parse(readFileSync(new URL('./fixtures/reunioes-escola.json', import.meta.url), 'utf8'));
  // As turmas da app de um professor.
  const minhas = ['12M', '10M', '10D', '12C', '12H2H3', '9A', '9B'];
  const todas = lerReunioesDocumento(paginas, minhas, 2026, 'reunioes.pdf') ?? [];
  const r = (x: { data: string; hora?: string; fim?: string; turma?: string; local?: string; exata: boolean }) =>
    `${x.data} ${x.hora}-${x.fim} ${x.turma} ${x.local}${x.exata ? '' : ' ?'}`;

  it('encontra cada turma com a data, a hora de início e fim e a sala do seu grupo', () => {
    expect(todas.filter((x: { exata: boolean }) => x.exata).map(r)).toEqual([
      '2026-12-16 15:00-16:50 12H2H3 (12H3) Sala D.0.01',
      '2026-12-16 17:00-18:50 10D Sala E.0.02',
      '2026-12-17 08:00-09:50 10M Sala D.0.01',
      '2026-12-17 17:00-18:50 12M Sala E.0.03',
      '2026-12-18 08:00-09:50 12C Sala D.0.02',
      '2026-12-18 10:00-11:50 12H2H3 (12H2) Sala E.0.02',
    ]);
  });

  it('9A e 9B: as turmas com letra à frente (D9A, G9A, M9A) ficam por confirmar', () => {
    const parecidas = todas.filter((x: { exata: boolean }) => !x.exata).map(r);
    expect(parecidas).toContain('2026-12-17 10:00-11:50 9A (D9A) Sala E.0.05 ?');
    expect(parecidas).toContain('2026-12-16 10:00-11:50 9B (D9B) Sala D.0.04 ?');
    expect(parecidas.every((t: string) => t.endsWith(' ?'))).toBe(true);
  });
});

describe('título em todas as páginas', async () => {
  const { readFileSync } = await import('node:fs');
  const { lerReunioesDocumento } = await import('../src/lib/reunioes');
  const paginas = JSON.parse(readFileSync(new URL('./fixtures/reunioes-escola.json', import.meta.url), 'utf8'));
  it('as reuniões da 2.ª página ficam com o título da 1.ª', () => {
    const l = lerReunioesDocumento(paginas, ['10M', 'D9A'], 2026) ?? [];
    expect(l.map((r) => `${r.turma} ${r.titulo}`)).toEqual(['10M Conselho de turma de avaliação', 'D9A Conselho de turma de avaliação']);
  });
});

describe('escala de serviço (pelo nome do docente)', async () => {
  const { lerEscala } = await import('../src/lib/reunioes');
  it('encontra o docente pelo nome completo ou abreviado, com a data e a hora do grupo', () => {
    const linhas = [
      'Escala de vigilâncias – Exames nacionais',
      '18/06/2027 9h30 – 12h00 Sala B.1.03',
      'Ana Santos',
      'Filipe João Carqueijeiro Malta',
      '21/06/2027 14h00 Sala B.1.04',
      'F. Malta (suplente)',
      'Rui Costa',
    ];
    const r = lerEscala(linhas, 'Filipe Malta', 2026, 'escala.pdf');
    expect(r.map((x) => `${x.data} ${x.hora}-${x.fim ?? ''} ${x.titulo} ${x.local ?? ''} ${x.funcao ?? ''}`.trim())).toEqual([
      '2027-06-18 09:30-12:00 Vigilância Sala B.1.03',
      '2027-06-21 14:00- Vigilância Sala B.1.04 Suplente',
    ]);
    expect(r.every((x) => x.tipo === 'servico')).toBe(true);
  });
  it('sem nome do docente, não lê nada', () => {
    expect(lerEscala(['18/06 Filipe Malta'], '', 2026)).toEqual([]);
  });
});
