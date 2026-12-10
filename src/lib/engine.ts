import { addDays, diffDays, inRange, weekday } from './dates';
import { ehGeral, ensinoDe, fimDoAno, minutosDe, tiraODia, type Ausencia, type CalendarioEscolar, type Disciplina, type ISODate, type Modulo, type PeriodoTurma } from './types';

export interface DiaDeAula {
  data: ISODate;
  tempos: number;
}

export interface Sessao {
  data: ISODate;
  tempos: number;
}

export interface PlanoModulo {
  modulo: Modulo;
  totalTempos: number;
  sessoes: Sessao[];
  inicio?: ISODate;
  fim?: ISODate;
  /** Tempos já dados até hoje (inclusive). */
  dados: number;
  /** Tempos que não cabem até ao fim do ano letivo. */
  emFalta: number;
}

export interface PlanoDisciplina {
  disciplina: Disciplina;
  inicio: ISODate;
  fim: ISODate;
  dias: DiaDeAula[];
  /** Dias de aula sem contar os dias sem aulas (greves, doença...): para comparar previstas e perdidas. */
  diasSemFaltas: DiaDeAula[];
  /** Aulas (ou tempos) não dadas por um dia sem aulas, com o motivo. "conta": ficou registada como aula. */
  semAulas: { data: ISODate; tempos: number; motivo: string; conta?: boolean }[];
  modulos: PlanoModulo[];
  temposDisponiveis: number;
  temposNecessarios: number;
}

export function temposDoModulo(m: Pick<Modulo, 'quantidade' | 'unidade'>, minutosPorTempo: number): number {
  if (!(m.quantidade > 0)) return 0;
  return m.unidade === 't' ? Math.round(m.quantidade) : Math.round((m.quantidade * 60) / minutosPorTempo);
}

export function horasParaTempos(horas: number, minutosPorTempo: number): number {
  return Math.round((horas * 60) / minutosPorTempo);
}

/** Motivo pelo qual um dia não tem aula, ou null se é dia letivo para esta turma. */
export function motivoSemAula(
  data: ISODate,
  cal: CalendarioEscolar,
  turma: string,
  periodosTurma: PeriodoTurma[],
  diasSemAula: ISODate[] = [],
  ausencias: Ausencia[] = [],
  disciplinaId?: string,
): string | null {
  for (const i of cal.interrupcoes) if (inRange(data, i.inicio, i.fim)) return i.nome;
  for (const f of cal.feriados) if (f.data === data) return f.nome;
  for (const p of periodosTurma) if (p.turma === turma && inRange(data, p.inicio, p.fim)) return p.nome;
  for (const a of ausencias) if (tiraODia(a, disciplinaId) && inRange(data, a.inicio, a.fim)) return a.nome;
  if (diasSemAula.includes(data)) return 'Sem aula';
  return null;
}

export function limitesDisciplina(d: Disciplina, cal: CalendarioEscolar): { inicio: ISODate; fim: ISODate } {
  const inicioNivel = cal.inicioPorEnsino?.[ensinoDe(d)] ?? cal.inicio;
  const inicio = d.inicio && d.inicio > inicioNivel ? d.inicio : inicioNivel;
  const fimAno = fimDoAno(cal, d.ano);
  const fim = d.fim && d.fim < fimAno ? d.fim : fimAno;
  return { inicio, fim };
}

export function diasDeAula(d: Disciplina, cal: CalendarioEscolar, periodosTurma: PeriodoTurma[], ausencias: Ausencia[] = []): DiaDeAula[] {
  const { inicio, fim } = limitesDisciplina(d, cal);
  const dias: DiaDeAula[] = [];
  if (!d.tempos.some((t) => t > 0)) return dias;
  for (let data = inicio; data <= fim; data = addDays(data, 1)) {
    const tempos = d.tempos[weekday(data)] ?? 0;
    if (tempos <= 0) continue;
    if (motivoSemAula(data, cal, d.turma, periodosTurma, d.diasSemAula, ausencias, d.id)) continue;
    // Só alguns tempos perdidos nesse dia (ex.: 1 dos 2): no profissional, o módulo avança só esses.
    const perdidos = ausencias.filter((a) => !a.conta && a.disciplinaId === d.id && a.tempos && a.inicio === data).reduce((s, a) => s + a.tempos!, 0);
    if (tempos - perdidos <= 0) continue;
    dias.push({ data, tempos: tempos - perdidos });
  }
  return dias;
}

/**
 * Distribui os módulos, por ordem, pelos dias de aula. Quando um módulo
 * termina a meio de um dia, o seguinte começa nesse mesmo dia.
 */
export function planear(
  d: Disciplina,
  cal: CalendarioEscolar,
  periodosTurma: PeriodoTurma[],
  hoje: ISODate,
  ausencias: Ausencia[] = [],
): PlanoDisciplina {
  const { inicio, fim } = limitesDisciplina(d, cal);
  // Um dia perdido (falta, greve) não apaga tempos: o módulo continua nas aulas seguintes.
  const dias = diasDeAula(d, cal, periodosTurma, ausencias);
  const temposAno = dias.reduce((s, x) => s + x.tempos, 0);
  const modulos: PlanoModulo[] = d.modulos.map((modulo) => ({
    modulo,
    // Disciplina anual (ensino geral): ocupa todas as aulas do ano.
    totalTempos: modulo.anual ? temposAno : temposDoModulo(modulo, minutosDe(d, cal)),
    sessoes: [],
    dados: 0,
    emFalta: 0,
  }));

  let mi = 0;
  let restante = modulos[0]?.totalTempos ?? 0;
  const avancar = () => {
    mi++;
    restante = modulos[mi]?.totalTempos ?? 0;
  };
  while (mi < modulos.length && restante === 0) avancar();

  for (const dia of dias) {
    let livres = dia.tempos;
    while (livres > 0 && mi < modulos.length) {
      const usados = Math.min(livres, restante);
      modulos[mi].sessoes.push({ data: dia.data, tempos: usados });
      livres -= usados;
      restante -= usados;
      while (mi < modulos.length && restante === 0) avancar();
    }
    if (mi >= modulos.length) break;
  }

  for (const pm of modulos) {
    pm.inicio = pm.sessoes[0]?.data;
    pm.fim = pm.sessoes[pm.sessoes.length - 1]?.data;
    const marcados = pm.sessoes.reduce((s, x) => s + x.tempos, 0);
    pm.emFalta = pm.totalTempos - marcados;
    pm.dados = pm.sessoes.filter((s) => s.data <= hoje).reduce((s, x) => s + x.tempos, 0);
  }

  const diasSemFaltas = ausencias.length ? diasDeAula(d, cal, periodosTurma, []) : dias;
  const semAulas: PlanoDisciplina['semAulas'] = [];
  if (ausencias.length) {
    const porData = new Map(dias.map((x) => [x.data, x.tempos]));
    for (const x of diasSemFaltas) {
      const perdidos = x.tempos - (porData.get(x.data) ?? 0);
      if (perdidos > 0) {
        const a = ausencias.find((a) => !a.conta && inRange(x.data, a.inicio, a.fim) && (tiraODia(a, d.id) || (a.disciplinaId === d.id && a.inicio === x.data)));
        semAulas.push({ data: x.data, tempos: perdidos, motivo: a?.nome ?? 'Sem aula' });
      }
      const c = ausencias.find((a) => a.conta && inRange(x.data, a.inicio, a.fim) && (!a.disciplinaId || a.disciplinaId === d.id));
      if (c) semAulas.push({ data: x.data, tempos: c.tempos ?? x.tempos, motivo: c.nome, conta: true });
    }
  }

  return {
    disciplina: d,
    inicio,
    fim,
    dias,
    diasSemFaltas,
    semAulas,
    modulos,
    temposDisponiveis: dias.reduce((s, x) => s + x.tempos, 0),
    temposNecessarios: modulos.reduce((s, x) => s + x.totalTempos, 0),
  };
}

/** "25 h", "12,5 h", "0,8 h" */
export function fmtHoras(h: number): string {
  const r = Math.round(h * 10) / 10;
  return `${String(r).replace('.', ',')} h`;
}

/**
 * Quantidade para mostrar: no profissional, em horas (tempos × os minutos que
 * cada tempo conta na disciplina); no ensino geral, em tempos.
 */
export function quantidade(tempos: number, d: Disciplina, cal: Pick<CalendarioEscolar, 'minutosPorTempo'>): string {
  if (ehGeral(d)) return `${tempos} ${tempos === 1 ? 'tempo' : 'tempos'}`;
  return fmtHoras((tempos * minutosDe(d, cal)) / 60);
}

/**
 * O que já foi dado do total. No profissional, em horas e em tempos (as
 * escolas fazem a conta de maneiras diferentes) sobre o total em horas:
 * "10 h (12 tempos) de 25 h". No ensino geral, em tempos: "50 de 188 tempos".
 */
export function dadoDoTotal(dados: number, total: number, d: Disciplina, cal: Pick<CalendarioEscolar, 'minutosPorTempo'>): string {
  if (ehGeral(d)) return `${dados} de ${total} tempos`;
  return `${quantidade(dados, d, cal)} (${dados} ${dados === 1 ? 'tempo' : 'tempos'}) de ${quantidade(total, d, cal)}`;
}

/** Nome da interrupção letiva ou do feriado nesse dia (sem aulas para ninguém), ou null. */
export function pausaNoDia(cal: CalendarioEscolar, data: ISODate): string | null {
  const i = cal.interrupcoes.find((x) => inRange(data, x.inicio, x.fim));
  if (i) return i.nome;
  const f = cal.feriados.find((x) => x.data === data);
  return f ? f.nome : null;
}

/**
 * Períodos letivos: o ano dividido pelas interrupções longas (Natal, Páscoa;
 * 5 dias ou mais). Uma só divisão dá semestres; duas ou mais, períodos.
 */
export function periodosLetivos(cal: CalendarioEscolar, inicio: ISODate, fim: ISODate): { nome: string; inicio: ISODate; fim: ISODate }[] {
  const longas = cal.interrupcoes
    .filter((i) => i.fim >= inicio && i.inicio <= fim)
    .filter((i) => /natal|p[aá]scoa|semestre/i.test(i.nome) || diffDays(i.inicio, i.fim) >= 4)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const out: { nome: string; inicio: ISODate; fim: ISODate }[] = [];
  let ini = inicio;
  for (const i of longas) {
    if (i.inicio > ini) out.push({ nome: '', inicio: ini, fim: addDays(i.inicio, -1) });
    ini = addDays(i.fim, 1);
  }
  if (ini <= fim) out.push({ nome: '', inicio: ini, fim });
  // As datas mostradas são dias de escola: sem fins de semana nem feriados (o 2.º período começa a 4/1, não a 1/1).
  const feriado = (d: ISODate) => weekday(d) >= 5 || cal.feriados.some((f) => f.data === d);
  for (const p of out) {
    while (p.inicio < p.fim && feriado(p.inicio)) p.inicio = addDays(p.inicio, 1);
    while (p.fim > p.inicio && feriado(p.fim)) p.fim = addDays(p.fim, -1);
  }
  const tipo = out.length === 2 ? 'semestre' : 'período';
  return out.map((p, k) => ({ ...p, nome: out.length === 1 ? 'Ano letivo' : `${k + 1}.º ${tipo}` }));
}

export interface ResumoPeriodo {
  nome: string;
  inicio: ISODate;
  fim: ISODate;
  /** Tempos previstos no período, contando com os dias sem aulas (greves, doença...). */
  previstos: number;
  aulasPrevistas: number;
  /** Tempos dados até hoje. */
  dados: number;
  aulasDadas: number;
  /** Tempos perdidos em dias sem aulas. */
  perdidos: number;
  /** Aulas (dias) perdidas por inteiro. */
  aulasPerdidas: number;
}

/** Aulas previstas e dadas por período (ensino geral). */
export function aulasPorPeriodo(plano: PlanoDisciplina, cal: CalendarioEscolar, hoje: ISODate): ResumoPeriodo[] {
  const soma = (l: DiaDeAula[]) => l.reduce((s, x) => s + x.tempos, 0);
  return periodosLetivos(cal, plano.inicio, plano.fim).map((p) => {
    const dentro = (x: DiaDeAula) => x.data >= p.inicio && x.data <= p.fim;
    const dias = plano.dias.filter(dentro);
    const todos = (plano.diasSemFaltas ?? plano.dias).filter(dentro);
    const dadas = dias.filter((x) => x.data <= hoje);
    return {
      ...p,
      previstos: soma(todos),
      aulasPrevistas: todos.length,
      dados: soma(dadas),
      aulasDadas: dadas.length,
      perdidos: soma(todos) - soma(dias),
      aulasPerdidas: todos.filter((x) => !dias.some((y) => y.data === x.data)).length,
    };
  });
}
