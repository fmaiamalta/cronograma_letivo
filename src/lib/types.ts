/** Datas sempre no formato ISO "AAAA-MM-DD", sem horas nem fuso. */
export type ISODate = string;

export type Componente =
  // Ensino profissional
  | 'sociocultural' | 'cientifica' | 'tecnologica' | 'fct'
  // Ensino básico
  | 'linguas' | 'matcien' | 'expressoes' | 'outras'
  // Ensino secundário científico-humanístico
  | 'geral' | 'especifica' | 'transversal';

export type Ensino = 'profissional' | 'basico' | 'secundario';

export const ENSINOS: { id: Ensino; nome: string; anos: Ano[] }[] = [
  { id: 'profissional', nome: 'Profissional', anos: [10, 11, 12] },
  { id: 'basico', nome: 'Básico', anos: [5, 6, 7, 8, 9] },
  { id: 'secundario', nome: 'Secundário (científico-humanístico)', anos: [10, 11, 12] },
];

export const ANOS: Ano[] = [5, 6, 7, 8, 9, 10, 11, 12];

export const COMPONENTES: { id: Componente; nome: string; ensino: Ensino }[] = [
  { id: 'sociocultural', nome: 'Sociocultural', ensino: 'profissional' },
  { id: 'cientifica', nome: 'Científica', ensino: 'profissional' },
  { id: 'tecnologica', nome: 'Tecnológica', ensino: 'profissional' },
  { id: 'fct', nome: 'Contexto de Trabalho', ensino: 'profissional' },
  { id: 'linguas', nome: 'Línguas e Estudos Sociais', ensino: 'basico' },
  { id: 'matcien', nome: 'Matemática e Ciências', ensino: 'basico' },
  { id: 'expressoes', nome: 'Expressões e Tecnologias', ensino: 'basico' },
  { id: 'outras', nome: 'Outras', ensino: 'basico' },
  { id: 'geral', nome: 'Formação Geral', ensino: 'secundario' },
  { id: 'especifica', nome: 'Formação Específica', ensino: 'secundario' },
  { id: 'transversal', nome: 'Transversal / Opcional', ensino: 'secundario' },
];

export type Ano = 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export interface Periodo {
  id: string;
  nome: string;
  inicio: ISODate;
  fim: ISODate;
}

export interface Feriado {
  id: string;
  data: ISODate;
  nome: string;
}

export interface CalendarioEscolar {
  anoLetivo: string; // "2026/2027"
  escola: string;
  inicio: ISODate;
  /** Fim das aulas por ano de escolaridade (os anos em falta usam o mais tardio). */
  fimPorAno: Partial<Record<Ano, ISODate>>;
  /** Início das aulas por nível, quando difere do início geral (ex.: secundário a 21/09). */
  inicioPorEnsino?: Partial<Record<Ensino, ISODate>>;
  interrupcoes: Periodo[];
  feriados: Feriado[];
  /** Horas de início dos tempos da escola ("08:15", "09:15", "10:25", ...). */
  horasTempos?: string[];
  /** Duração de um tempo letivo, em minutos. */
  minutosPorTempo: number;
  /** Nome do ficheiro de onde veio, se foi importado. */
  importadoDe?: string;
}

export interface EntradaCatalogo {
  codigo: string;
  nome: string;
  horas: number;
  pontos?: number;
  componente: Componente;
  qualificacao?: string;
  opcional?: boolean;
  /** Módulo sem código, criado à mão no horário (ex.: "Base 1 · Pesquisar..."). */
  modulo?: boolean;
  /** Criado à mão no horário (não veio de um referencial): pode ser atualizado. */
  manual?: boolean;
}

export interface Tarefa {
  id: string;
  titulo: string;
  descricao?: string;
  /** Dia da tarefa, ou início de um período. */
  data?: ISODate;
  /** Fim do período (só nas tarefas com início e fim). */
  fim?: ISODate;
  feita: boolean;
}

/** Último dia de uma tarefa: o fim do período ou o próprio dia. */
export function prazo(t: Tarefa): ISODate | undefined {
  return t.fim ?? t.data;
}

export interface Modulo {
  id: string;
  codigo?: string;
  nome: string;
  quantidade: number;
  unidade: 'h' | 't'; // horas ou tempos
  tarefas: Tarefa[];
  /** Ensino geral: a disciplina inteira, que ocupa todas as aulas do ano. */
  anual?: boolean;
}

/** Uma disciplina dada pelo professor a uma turma. */
export interface Disciplina {
  id: string;
  turma: string;
  nome: string;
  ano: Ano;
  /** Sem valor = profissional (dados antigos). */
  ensino?: Ensino;
  componente: Componente;
  cor: string;
  /** Tempos por dia da semana, índice 0 = segunda ... 6 = domingo. */
  tempos: number[];
  inicio?: ISODate;
  fim?: ISODate;
  /**
   * Minutos que cada tempo conta para as horas dos módulos (ex.: aulas de 50 min
   * que contam 60). Sem valor: a duração do tempo no calendário.
   */
  minutosPorTempo?: number;
  /** Aulas da semana, com hora. Com aulas, os tempos por dia saem daqui. */
  aulas?: Aula[];
  /** Dias concretos sem aula (visita de estudo, greve, reunião). */
  diasSemAula: ISODate[];
  modulos: Modulo[];
}

/**
 * Dias sem aulas em todas as disciplinas (greve, doença, formação). Valem para
 * todas as disciplinas; no profissional, os módulos passam para as aulas seguintes.
 */
export interface Ausencia extends Periodo {
  /** Só esta disciplina (sem valor: todas). */
  disciplinaId?: string;
  /** Só estes tempos da disciplina nesse dia (sem valor: o dia todo). */
  tempos?: number;
  /** Hora do primeiro tempo perdido, para riscar os tempos certos no horário. */
  hora?: string;
  /**
   * Conta como aula (sumário numerado): fica registada, mas o cronograma não
   * avança. Sem valor: o sumário não é numerado e os módulos passam para as
   * aulas seguintes.
   */
  conta?: boolean;
}

/** A ausência tira o dia inteiro a esta disciplina? (As de outra disciplina e as de alguns tempos, não.) */
export function tiraODia(a: Ausencia, disciplinaId?: string): boolean {
  return !a.conta && (!a.disciplinaId || (a.disciplinaId === disciplinaId && !a.tempos));
}

export const MOTIVOS_AUSENCIA = ['Greve', 'Doença', 'Consulta', 'Formação', 'Serviço oficial', 'Visita de estudo', 'Prova', 'Reunião', 'Outro'];

/** Aula semanal de uma disciplina: dia, hora de início e tempos seguidos. */
export interface Aula {
  id: string;
  /** 0 = segunda ... 6 = domingo */
  dia: number;
  /** "HH:MM" */
  inicio: string;
  tempos: number;
  sala?: string;
}

/** Horas do professor que não são aulas (Equipa TIC, apoio, reuniões). */
export interface Atividade {
  id: string;
  nome: string;
  dia: number;
  inicio: string;
  fim: string;
  sala?: string;
}

/** Uma reunião (conselho de turma, departamento, ...). */
export interface Reuniao {
  id: string;
  data: ISODate;
  /** "HH:MM" */
  hora?: string;
  /** Fim, se se souber. */
  fim?: string;
  turma?: string;
  titulo: string;
  local?: string;
  /** Ficheiro de onde veio. */
  origem?: string;
  /** Reunião (sem valor) ou serviço da escala (vigilância, secretariado, ...). */
  tipo?: 'reuniao' | 'servico';
  /** Serviço: a função, se a escala a disser (ex.: vigilante, suplente). */
  funcao?: string;
}

/** Um bloco do horário semanal (uma aula, uma reunião, ...). */
export interface Bloco {
  id: string;
  /** 0 = segunda ... 6 = domingo */
  dia: number;
  /** "HH:MM" */
  inicio: string;
  fim: string;
  /** Nome da disciplina ou da atividade ("Equipa TIC", "Reuniões"). */
  titulo: string;
  /** Sem turmas = não é aula (não conta tempos). */
  turmas: string[];
  sala?: string;
  /** Tempos que o bloco ocupa, quando o ficheiro o diz (PDF); senão conta-se pela duração. */
  tempos?: number;
  /** Bloco posto à mão: ligado diretamente a esta disciplina. */
  disciplinaId?: string;
}

export interface HorarioSemanal {
  blocos: Bloco[];
  /** Nome do ficheiro importado. */
  origem?: string;
  importado?: ISODate;
}

/** Períodos em que a turma inteira não tem aulas (FCT, intercâmbio). */
export interface PeriodoTurma extends Periodo {
  turma: string;
}

export interface Estado {
  versao: 1;
  calendario: CalendarioEscolar;
  disciplinas: Disciplina[];
  periodosTurma: PeriodoTurma[];
  /** Sem valor em dados antigos. */
  ausencias?: Ausencia[];
  /** Grelha importada (versões antigas). Agora o horário sai das aulas de cada disciplina. */
  horario?: HorarioSemanal;
  /** Outras horas do horário (Equipa TIC, apoio, reuniões). */
  atividades?: Atividade[];
  /** Nome do docente, para o cabeçalho e os PDF (opcional). */
  docente?: string;
  /** Reuniões (lidas do calendário da escola ou escritas à mão). */
  reunioes?: Reuniao[];
  /** Minutos que cada tempo conta no profissional, para todas as disciplinas (e as novas). */
  minutosProfissional?: number;
  catalogo: EntradaCatalogo[];
  /** Links para documentos (OneDrive, SharePoint, Teams, Google Drive...). Sem turma: gerais. */
  ligacoes?: Ligacao[];
}

export interface Ligacao {
  id: string;
  nome: string;
  url: string;
  /** Turma a que pertence; sem valor, é geral (ex.: modelos). */
  turma?: string;
}

export function ensinoDe(d: { ensino?: Ensino }): Ensino {
  return d.ensino ?? 'profissional';
}

/** Ensino geral (básico ou secundário): disciplina anual, sem módulos. */
/** Minutos que um tempo desta disciplina conta para as horas dos módulos. */
export function minutosDe(d: Pick<Disciplina, 'minutosPorTempo'>, cal: Pick<CalendarioEscolar, 'minutosPorTempo'>): number {
  return d.minutosPorTempo ?? cal.minutosPorTempo;
}

export function ehGeral(d: { ensino?: Ensino }): boolean {
  return ensinoDe(d) !== 'profissional';
}

/** Fim das aulas de um ano; se o calendário não o tiver, o mais tardio dos que tem. */
export function fimDoAno(cal: { fimPorAno: Partial<Record<Ano, ISODate>> }, ano: Ano): ISODate {
  return cal.fimPorAno[ano] ?? Object.values(cal.fimPorAno).reduce((a, b) => (b! > a! ? b : a))!;
}

/**
 * Dados antigos: os "dias sem aula desta disciplina" passam para Sem aulas,
 * como ausências dessa disciplina (o dia todo). Pode correr várias vezes.
 */
export function migrarDiasSemAula(e: Estado): Estado {
  return coresDiferentes(garantirAnual(migrarDias(e)));
}

/** Cores das disciplinas: bem distintas entre si, em fundo claro e escuro. */
export const CORES = [
  '#a0522d', '#d9893f', '#1b6b7a', '#5aa9b8', '#2f7d4f', '#7fb98f', '#5b3f8c', '#a68fcf',
  '#b2456e', '#6b7280', '#3d5a99', '#8c6d1f', '#9c3fa3', '#5f7f1f', '#d06a5a', '#2e8fb0',
];

/** Primeira cor da paleta que nenhuma das disciplinas usa (se estiverem todas usadas, a menos repetida). */
export function corLivre(disciplinas: Pick<Disciplina, 'cor'>[]): string {
  const usadas = disciplinas.map((d) => d.cor.toLowerCase());
  return CORES.find((c) => !usadas.includes(c)) ?? [...CORES].sort((a, b) => usadas.filter((u) => u === a).length - usadas.filter((u) => u === b).length)[0];
}

/** Duas disciplinas com a mesma cor: a segunda passa a ter uma cor livre. */
function coresDiferentes(e: Estado): Estado {
  const cores = e.disciplinas.map((d) => d.cor.toLowerCase());
  if (new Set(cores).size === cores.length) return e;
  const out: Disciplina[] = [];
  for (const d of e.disciplinas) out.push(out.some((x) => x.cor.toLowerCase() === d.cor.toLowerCase()) ? { ...d, cor: corLivre([...out, ...e.disciplinas]) } : d);
  return { ...e, disciplinas: out };
}

/** Ensino geral sem o "módulo" anual (ex.: criada a partir do horário): ganha-o, para aparecer no cronograma. */
function garantirAnual(e: Estado): Estado {
  if (!e.disciplinas.some((d) => ehGeral(d) && !d.modulos.some((m) => m.anual))) return e;
  return {
    ...e,
    disciplinas: e.disciplinas.map((d) =>
      ehGeral(d) && !d.modulos.some((m) => m.anual)
        ? { ...d, modulos: [{ id: `anual-${d.id}`, nome: d.nome, quantidade: 0, unidade: 't' as const, anual: true, tarefas: d.modulos.flatMap((m) => m.tarefas) }] }
        : d,
    ),
  };
}

function migrarDias(e: Estado): Estado {
  if (!e.disciplinas.some((d) => d.diasSemAula?.length)) return e;
  const novas: Ausencia[] = e.disciplinas.flatMap((d) =>
    (d.diasSemAula ?? []).map((data) => ({ id: `dsa-${d.id}-${data}`, nome: 'Sem aula', inicio: data, fim: data, disciplinaId: d.id })),
  );
  const ids = new Set((e.ausencias ?? []).map((a) => a.id));
  return {
    ...e,
    ausencias: [...(e.ausencias ?? []), ...novas.filter((a) => !ids.has(a.id))],
    disciplinas: e.disciplinas.map((d) => (d.diasSemAula?.length ? { ...d, diasSemAula: [] } : d)),
  };
}

/**
 * Muda de uma vez quantos minutos conta cada tempo em todas as disciplinas do
 * profissional (e fica para as que se criarem depois).
 */
export function aplicarMinutosProfissional(e: Estado, minutos: number): Estado {
  const proprio = minutos === e.calendario.minutosPorTempo ? undefined : minutos;
  return {
    ...e,
    minutosProfissional: minutos,
    disciplinas: e.disciplinas.map((d) => (ehGeral(d) ? d : { ...d, minutosPorTempo: proprio })),
  };
}

/** Minutos por tempo para uma disciplina nova do profissional (sem valor: o do calendário). */
export function minutosNovaDisciplina(e: Estado): number | undefined {
  return e.minutosProfissional && e.minutosProfissional !== e.calendario.minutosPorTempo ? e.minutosProfissional : undefined;
}
