import { normTurma } from './reunioes';
import type { Ausencia, Disciplina } from './types';

/** Cor de cada motivo sem aulas (os escritos à mão ficam com uma cor fixa tirada do nome). */
const MOTIVOS: Record<string, string> = {
  greve: '#d64545',
  doenca: '#e0892f',
  consulta: '#d3a72c',
  formacao: '#3a83c9',
  'servico oficial': '#7a5cc9',
  'visita de estudo': '#2f9e6b',
  prova: '#c2508a',
  reuniao: '#5b8a99',
  'sem aula': '#8a8f98',
};
const OUTRAS = ['#b0634a', '#4f9a9a', '#8f7d3a', '#6a7fd0', '#a35fa3', '#5c9a4f'];

const simples = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function corDoMotivo(nome: string): string {
  const n = simples(nome);
  for (const [k, cor] of Object.entries(MOTIVOS)) if (n === k || n.startsWith(k + ' ')) return cor;
  let h = 0;
  for (const c of n) h = (h * 31 + c.charCodeAt(0)) | 0;
  return OUTRAS[Math.abs(h) % OUTRAS.length];
}

/** Disciplina de uma turma ("12M", "12.º M" e "12 M" são a mesma). */
export function disciplinaDaTurma(disciplinas: Disciplina[], turma?: string): Disciplina | undefined {
  if (!turma) return undefined;
  const t = normTurma(turma);
  return disciplinas.find((d) => normTurma(d.turma) === t);
}

/** Igual a outra já na lista (mesmo motivo, dias, disciplina, tempos e "conta"). */
export function ausenciaRepetida(lista: Ausencia[], a: Omit<Ausencia, 'id'>): Ausencia | undefined {
  return lista.find((x) => simples(x.nome) === simples(a.nome) && x.inicio === a.inicio && x.fim === a.fim
    && (x.disciplinaId ?? '') === (a.disciplinaId ?? '') && (x.tempos ?? 0) === (a.tempos ?? 0) && !!x.conta === !!a.conta);
}

/** Apaga as repetidas, fica a primeira de cada. */
export function semRepetidas(lista: Ausencia[]): Ausencia[] {
  const out: Ausencia[] = [];
  for (const a of lista) if (!ausenciaRepetida(out, a)) out.push(a);
  return out;
}
