import type { Estado } from './types';

// Cópias de segurança guardadas neste aparelho: antes de o estado ser trocado
// por outro (o da conta, um exemplo, um ficheiro) e uma vez por dia.

const CHAVE = 'cronograma.copias';
const MAX = 10;

export interface Copia {
  quando: string;
  motivo: string;
  estado: Estado;
}

export function lerCopias(): Copia[] {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE) ?? '[]');
    return Array.isArray(v) ? (v as Copia[]) : [];
  } catch {
    return [];
  }
}

/** Resumo para a lista: "12M, 10D, 12C · 6 disciplinas". */
export function resumoCopia(e: Estado): string {
  const turmas = [...new Set(e.disciplinas.map((d) => d.turma))];
  const n = e.disciplinas.length;
  return `${n} disciplina${n === 1 ? '' : 's'}${turmas.length ? ` · ${turmas.slice(0, 6).join(', ')}${turmas.length > 6 ? '…' : ''}` : ''}`;
}

/** Guarda uma cópia (sem disciplinas não guarda; igual à última também não). */
export function guardarCopia(e: Estado, motivo: string): void {
  if (!e.disciplinas.length) return;
  const lista = lerCopias();
  const json = JSON.stringify(e);
  if (lista.length && JSON.stringify(lista[0].estado) === json) return;
  let nova = [{ quando: new Date().toISOString(), motivo, estado: e }, ...lista].slice(0, MAX);
  // Sem espaço: larga as mais antigas até caber.
  while (nova.length) {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(nova));
      return;
    } catch {
      nova = nova.slice(0, -1);
    }
  }
}

/** Uma cópia por dia, ao abrir a app. */
export function copiaDiaria(e: Estado): void {
  const hoje = new Date().toISOString().slice(0, 10);
  if (lerCopias().some((c) => c.quando.slice(0, 10) === hoje)) return;
  guardarCopia(e, 'Cópia diária');
}
