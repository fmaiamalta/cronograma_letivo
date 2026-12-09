import { uid } from './dates';
import type { ItemPDF } from './pdfLayout';
import { juntar, linhasDeItens } from './pdfLayout';
import type { ISODate, Reuniao } from './types';

// Calendário de reuniões dado pela escola (PDF, imagem ou texto). Cada escola
// faz o seu, por isso a leitura é geral: em cada linha procuram-se datas, horas
// e as turmas que estão na app; fica-se só com as reuniões dessas turmas. Uma
// data ou um tipo de reunião sozinhos numa linha valem para as linhas seguintes
// (tabelas com a data numa coluna e as turmas por baixo).

const MESES: Record<string, number> = {
  jan: 1, janeiro: 1, fev: 2, fevereiro: 2, mar: 3, marco: 3, abr: 4, abril: 4, mai: 5, maio: 5, jun: 6, junho: 6,
  jul: 7, julho: 7, ago: 8, agosto: 8, set: 9, setembro: 9, out: 10, outubro: 10, nov: 11, novembro: 11, dez: 12, dezembro: 12,
};

const TIPOS: [RegExp, string][] = [
  [/conselhos? de turma.*disciplinar/i, 'Conselho de turma disciplinar'],
  [/conselhos? de turma.*(intercalar|interc)/i, 'Conselho de turma intercalar'],
  [/conselhos? de turma.*(avalia|final|1\.?º? ?per|2\.?º? ?per|3\.?º? ?per|per[ií]odo|semestre)/i, 'Conselho de turma de avaliação'],
  [/conselhos? de turma/i, 'Conselho de turma'],
  [/conselho pedag/i, 'Conselho pedagógico'],
  [/conselho geral/i, 'Conselho geral'],
  [/reuni[aã]o geral|plen[aá]rio/i, 'Reunião geral de professores'],
  [/emaei|equipa multidisciplinar/i, 'Equipa multidisciplinar (EMAEI)'],
  [/coordena[cç][aã]o de curso|diretores? de curso|conselho de curso/i, 'Reunião de coordenação de curso'],
  [/\bpap\b|prova de aptid/i, 'Júri da PAP'],
  [/departamento/i, 'Reunião de departamento'],
  [/grupo (disciplinar|de recrutamento)/i, 'Reunião de grupo'],
  [/encarregados? de educa|\bpais\b/i, 'Reunião com encarregados de educação'],
  [/diretores? de turma|dt\b/i, 'Reunião de diretores de turma'],
  [/equipa pedag/i, 'Equipa pedagógica'],
  [/reuni[aã]o/i, 'Reunião'],
];

function semAcentos(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** "10.º M", "10ºM", "10 M", "10M" → "10m"; "D9A" fica "d9a". */
export function normTurma(t: string): string {
  return semAcentos(t).replace(/\.?\s*[ºo°]\s*/g, '').replace(/[^a-z0-9]/g, '');
}

/** Expressão que encontra a turma num texto, com ou sem "º", pontos e espaços (ex.: "10.º M", "10M"). */
function padraoTurma(turma: string): RegExp {
  const n = normTurma(turma);
  const m = n.match(/^([a-z]*)(\d+)([a-z0-9]*)$/);
  if (!m) return new RegExp(`\\b${n}\\b`, 'i');
  const [, antes, num, depois] = m;
  const letras = depois.split('').map((c) => c.replace(/[a-z]/, (x) => `[${x}${x.toUpperCase()}]`)).join('\\s?');
  return new RegExp(`(?<![\\dA-Za-z])${antes ? `${antes}\\s?` : `(?:[A-Za-z]\\s?)?`}${num}(?:\\s?\\.?\\s?[ºo°])?\\s?(?:ano\\s)?${letras}(?![A-Za-z0-9])`, 'i');
}

interface Achado { turma: string; pos: number }

function turmasNaLinha(linha: string, turmas: string[]): Achado[] {
  const out: Achado[] = [];
  for (const t of turmas) {
    const m = padraoTurma(t).exec(linha);
    if (m) out.push({ turma: t, pos: m.index });
  }
  return out.sort((a, b) => a.pos - b.pos);
}

/** Datas na linha: 15/12, 15-12-2026, 15 de dezembro, 15 dez. */
function datasNaLinha(linha: string, anoInicial: number): { data: ISODate; pos: number }[] {
  const out: { data: ISODate; pos: number }[] = [];
  const iso = (d: number, m: number, a?: number) => {
    const ano = a ? (a < 100 ? 2000 + a : a) : m >= 8 ? anoInicial : anoInicial + 1;
    return `${ano}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  for (const m of linha.matchAll(/(?<![\d:h])(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?(?![\d:h])/g)) {
    const d = Number(m[1]), mes = Number(m[2]);
    if (d >= 1 && d <= 31 && mes >= 1 && mes <= 12) out.push({ data: iso(d, mes, m[3] ? Number(m[3]) : undefined), pos: m.index! });
  }
  for (const m of semAcentos(linha).matchAll(/(?<!\d)(\d{1,2})(?:\s+de)?\s+(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?(?:\s+(?:de\s+)?(\d{4}))?/g)) {
    const d = Number(m[1]);
    if (d >= 1 && d <= 31) out.push({ data: iso(d, MESES[m[2]], m[3] ? Number(m[3]) : undefined), pos: m.index! });
  }
  return out.sort((a, b) => a.pos - b.pos);
}

/** Horas: 14:00, 14h00, 14h, 14H30. */
function horasNaLinha(linha: string): { hora: string; pos: number }[] {
  const out: { hora: string; pos: number }[] = [];
  for (const m of linha.matchAll(/(?<![\d/.-])(\d{1,2})\s?(?:[:hH]\s?(\d{2})|[hH](?![a-z]))(?![\d/])/g)) {
    const h = Number(m[1]), mi = Number(m[2] ?? 0);
    if (h >= 7 && h <= 23 && mi < 60) out.push({ hora: `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`, pos: m.index! });
  }
  return out;
}

function localNaLinha(linha: string): string | undefined {
  const m = linha.match(/\b(sala|bloco|biblioteca|audit[oó]rio|gabinete)\s*[:.]?\s*([A-Za-z0-9][\w.-]*)?/i);
  if (!m) return undefined;
  return m[2] && !/^(de|da|do)$/i.test(m[2]) ? `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}` : `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()}`;
}

/** Linhas de texto: do PDF, juntando os pedaços de cada linha da tabela; senão, o texto tal como está. */
export function linhasDoDocumento(texto: string, itens?: ItemPDF[]): string[] {
  if (itens?.length) return linhasDeItens(itens).map((l) => juntar(l));
  return texto.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
}

/**
 * Reuniões das turmas da app, a partir das linhas do documento. Cada turma
 * encontrada numa linha dá uma reunião, com a data e a hora mais próximas
 * (na linha ou, sem elas, as da linha anterior que as tinha).
 */
export function lerReunioes(linhas: string[], turmas: string[], anoInicial: number, origem?: string): Reuniao[] {
  const out: Reuniao[] = [];
  const vistas = new Set<string>();
  let dataAtual: ISODate | undefined;
  let horaAtual: string | undefined;
  let tipoAtual = 'Reunião';
  for (const linha of linhas) {
    const tipo = TIPOS.find(([re]) => re.test(linha))?.[1];
    const datas = datasNaLinha(linha, anoInicial);
    const horas = horasNaLinha(linha);
    const achadas = turmasNaLinha(linha, turmas);
    if (tipo) tipoAtual = tipo;
    if (!achadas.length) {
      // Cabeçalho (só data, hora ou tipo): vale para as linhas seguintes.
      if (datas.length) dataAtual = datas[datas.length - 1].data;
      if (horas.length) horaAtual = horas[horas.length - 1].hora;
      continue;
    }
    const local = localNaLinha(linha);
    for (const [k, a] of achadas.entries()) {
      // A data e a hora desta turma: as que estão entre ela e a turma seguinte; senão, as mais próximas antes.
      const ate = achadas[k + 1]?.pos ?? Infinity;
      // "14h00 – 10M" (a hora vem antes da turma) ou "10M 14h00" (vem depois): vê-se pela primeira da linha.
      const perto = <T extends { pos: number }>(l: T[]) => {
        if (!l.length) return undefined;
        const antes = [...l].reverse().find((x) => x.pos < a.pos);
        const depois = l.find((x) => x.pos >= a.pos && x.pos < ate);
        return l[0].pos < achadas[0].pos ? antes ?? depois : depois ?? antes;
      };
      const data = perto(datas)?.data ?? dataAtual;
      const hora = perto(horas)?.hora ?? horaAtual;
      if (!data) continue;
      const chave = `${data}|${hora ?? ''}|${a.turma}`;
      if (vistas.has(chave)) continue;
      vistas.add(chave);
      out.push({ id: uid(), data, hora, turma: a.turma, titulo: tipoAtual, local, origem });
    }
    if (datas.length) dataAtual = datas[datas.length - 1].data;
    if (horas.length) horaAtual = horas[horas.length - 1].hora;
  }
  return out.sort((a, b) => a.data.localeCompare(b.data) || (a.hora ?? '').localeCompare(b.hora ?? ''));
}

// ---- Tabela com células unidas (ex.: Data | Hora | Ano/Turma | Sala) ----
// A data e a hora aparecem uma vez, a meio de um grupo de turmas; os traços da
// tabela dizem até onde vai cada grupo. Sem traços, vale a data/hora mais perto.

export interface Traco { x1: number; y1: number; x2: number; y2: number }

/** "12H2H3" → ["12H2", "12H3"] (turmas juntas na app, separadas no documento). */
function partesDaTurma(turma: string): string[] {
  const m = turma.toUpperCase().replace(/\.?\s*º\s*/g, '').replace(/\s+/g, '').match(/^([A-Z]*)(\d+)(.*)$/);
  if (!m) return [turma];
  const partes = m[3].split(/(?=[A-Z])/).filter(Boolean);
  return partes.length > 1 ? partes.map((p) => `${m[1]}${m[2]}${p}`) : [turma];
}

/**
 * Turmas da app que correspondem a uma célula do documento. "exata": o mesmo
 * nome (ou parte de turmas juntas, como 12H2 de 12H2H3). "parecida": a célula
 * tem uma letra à frente (D9A para 9A); pode haver várias (G9A, M9A, D9A).
 */
export function turmaDaCelula(celula: string, turmas: string[]): { turma: string; exata: boolean } | null {
  const c = normTurma(celula);
  if (!c) return null;
  for (const t of turmas) if (normTurma(t) === c || partesDaTurma(t).some((p) => normTurma(p) === c)) return { turma: t, exata: true };
  for (const t of turmas) {
    const n = normTurma(t);
    if (/^\d/.test(n) && c.length === n.length + 1 && /^[a-z]/.test(c) && c.endsWith(n)) return { turma: t, exata: false };
  }
  return null;
}

interface Celula { texto: string; y: number }

export type ReuniaoLida = Reuniao & { exata: boolean };

/** Linha do cabeçalho da tabela ("Data", "Hora", "Turma"), se a página a tiver. */
function cabecalho(itens: ItemPDF[]): ItemPDF[] | undefined {
  return linhasDeItens(itens).find((l) => {
    const t = semAcentos(l.map((i) => i.s).join(' '));
    return /\bdata\b/.test(t) && /\bhora/.test(t) && /turma/.test(t);
  });
}

/** Documento com várias páginas: uma página sem cabeçalho continua a tabela da anterior. */
export function lerReunioesDocumento(paginas: { itens: ItemPDF[]; tracos: Traco[] }[], turmas: string[], anoInicial: number, origem?: string): ReuniaoLida[] | null {
  let cabAnterior: ItemPDF[] | undefined;
  // O título ("Conselhos de Turma de Avaliação") costuma estar só na 1.ª página.
  let titulo: string | undefined;
  let algum = false;
  const out: ReuniaoLida[] = [];
  for (const p of paginas) {
    const cab = cabecalho(p.itens);
    titulo = TIPOS.find(([re]) => p.itens.some((i) => re.test(i.s)))?.[1] ?? titulo;
    const r = lerReunioesTabela(p.itens, p.tracos, turmas, anoInicial, origem, cab ? undefined : cabAnterior, titulo);
    if (r) { algum = true; out.push(...r); }
    if (cab) cabAnterior = cab;
  }
  return algum ? out : null;
}

export function lerReunioesTabela(itens: ItemPDF[], tracos: Traco[], turmas: string[], anoInicial: number, origem?: string, cabAnterior?: ItemPDF[], tituloDoc?: string): ReuniaoLida[] | null {
  const linhas = linhasDeItens(itens);
  // Cabeçalho: a linha com "Data", "Hora" e "Turma" (ou o da página anterior, se a tabela continua).
  const cabAqui = cabecalho(itens);
  const cab = cabAqui ?? cabAnterior;
  if (!cab) return null;
  const col = (re: RegExp) => cab.find((i) => re.test(semAcentos(i.s)));
  const cData = col(/^data/), cHora = col(/^hora/), cTurma = col(/turma/), cSala = col(/^(sala|local)/);
  if (!cData || !cHora || !cTurma) return null;
  const centros = [cData, cHora, cTurma, cSala].filter(Boolean).map((i) => ({ i: i!, cx: i!.x + i!.w / 2 })).sort((a, b) => a.cx - b.cx);
  const limites = (it: ItemPDF) => {
    const k = centros.findIndex((c) => c.i === it);
    return [k ? (centros[k - 1].cx + centros[k].cx) / 2 : -Infinity, k < centros.length - 1 ? (centros[k].cx + centros[k + 1].cx) / 2 : Infinity];
  };
  const naColuna = (it: ItemPDF) => {
    const [a, b] = limites(it);
    return (l: ItemPDF[]) => l.filter((x) => x.x + x.w / 2 > a && x.x + x.w / 2 < b);
  };
  const yCab = cabAqui ? cab[0].y : Infinity;
  const corpo = linhas.filter((l) => l[0].y < yCab - 2);
  const celulas = (it: ItemPDF): Celula[] => corpo.map((l) => ({ texto: juntar(naColuna(it)(l)), y: l[0].y })).filter((c) => c.texto);

  // Fronteiras dos grupos numa coluna: os traços horizontais que a atravessam.
  const fronteiras = (it: ItemPDF): number[] => {
    const [a, b] = limites(it);
    const cx = it.x + it.w / 2;
    const ys = tracos
      .filter((s) => Math.abs(s.y1 - s.y2) < 1 && Math.min(s.x1, s.x2) <= Math.max(cx, a + 2) && Math.max(s.x1, s.x2) >= Math.min(cx, b - 2) && s.y1 < yCab)
      .map((s) => s.y1)
      .sort((p, q) => q - p);
    const out: number[] = [];
    for (const y of ys) if (!out.length || out[out.length - 1] - y > 1.5) out.push(y);
    return out;
  };
  const doGrupo = (lista: Celula[], fr: number[], y: number): Celula | undefined => {
    if (fr.length >= 2) {
      const cima = [...fr].reverse().find((f) => f > y) ?? Infinity;
      const baixo = fr.find((f) => f < y) ?? -Infinity;
      const dentro = lista.filter((c) => c.y < cima && c.y > baixo);
      if (dentro.length) return dentro[0];
    }
    return [...lista].sort((p, q) => Math.abs(p.y - y) - Math.abs(q.y - y))[0];
  };

  const datas = celulas(cData).map((c) => ({ ...c, data: datasNaLinha(c.texto, anoInicial)[0]?.data })).filter((c) => c.data);
  const horas = celulas(cHora).map((c) => ({ ...c, h: horasNaLinha(c.texto) })).filter((c) => c.h.length);
  const frData = fronteiras(cData), frHora = fronteiras(cHora);
  const titulo = tituloDoc ?? TIPOS.find(([re]) => itens.some((i) => re.test(i.s)))?.[1] ?? 'Reunião';
  const out: ReuniaoLida[] = [];
  for (const c of celulas(cTurma)) {
    const t = turmaDaCelula(c.texto, turmas);
    if (!t) continue;
    const d = doGrupo(datas, frData, c.y) as (Celula & { data: string }) | undefined;
    const h = doGrupo(horas, frHora, c.y) as (Celula & { h: { hora: string }[] }) | undefined;
    if (!d) continue;
    const sala = cSala ? juntar(naColuna(cSala)(corpo.find((l) => l[0].y === c.y) ?? [])) : '';
    out.push({
      id: uid(), data: d.data, hora: h?.h[0]?.hora, fim: h?.h[1]?.hora,
      turma: normTurma(c.texto) === normTurma(t.turma) ? t.turma : `${t.turma} (${c.texto})`,
      titulo, local: sala ? `Sala ${sala}` : undefined, origem, exata: t.exata,
    });
  }
  return out.sort((a, b) => a.data.localeCompare(b.data) || (a.hora ?? '').localeCompare(b.hora ?? ''));
}

// ---- Escala de serviço (vigilâncias, secretariado, ...) ----
// As escalas listam professores, não turmas: procura-se o nome do docente da
// app. Leitura geral, por linhas (afina-se com o documento da escola).

const SERVICOS: [RegExp, string][] = [
  [/vigil/i, 'Vigilância'],
  [/secretariado/i, 'Secretariado de exames'],
  [/coadjuv/i, 'Coadjuvação'],
  [/substitui/i, 'Substituição'],
  [/biblioteca/i, 'Biblioteca'],
  [/apoio/i, 'Apoio'],
  [/permanência|permanencia/i, 'Permanência'],
];

/** Formas do nome a procurar: "Filipe João Malta" → nome completo, "Filipe Malta", "F. Malta". */
export function formasDoNome(nome: string): RegExp[] {
  const p = semAcentos(nome).split(/\s+/).filter((x) => x.length > 1 && !/^(de|da|do|dos|das|e)$/.test(x));
  if (p.length < 2) return p.length ? [new RegExp(`\\b${p[0]}\\b`)] : [];
  const [primeiro, ultimo] = [p[0], p[p.length - 1]];
  return [
    new RegExp(`\\b${primeiro}\\b.*\\b${ultimo}\\b`),
    new RegExp(`\\b${primeiro[0]}\\.?\\s+(?:\\w\\.?\\s+)*${ultimo}\\b`),
    new RegExp(`\\b${ultimo}\\b,?\\s+${primeiro}\\b`),
  ];
}

/** Marcações de serviço do docente: linhas com o nome, com a data e a hora da linha (ou das anteriores). */
export function lerEscala(linhas: string[], docente: string, anoInicial: number, origem?: string): Reuniao[] {
  const formas = formasDoNome(docente);
  if (!formas.length) return [];
  const out: Reuniao[] = [];
  let dataAtual: ISODate | undefined;
  let horaAtual: string | undefined;
  let fimAtual: string | undefined;
  let servicoAtual = 'Serviço';
  let localAtual: string | undefined;
  for (const linha of linhas) {
    const t = semAcentos(linha);
    const datas = datasNaLinha(linha, anoInicial);
    const horas = horasNaLinha(linha);
    const serv = SERVICOS.find(([re]) => re.test(linha))?.[1];
    if (datas.length) dataAtual = datas[0].data;
    if (horas.length) { horaAtual = horas[0].hora; fimAtual = horas[1]?.hora; }
    if (serv) servicoAtual = serv;
    localAtual = localNaLinha(linha) ?? localAtual;
    if (!formas.some((re) => re.test(t)) || !dataAtual) continue;
    out.push({ id: uid(), data: dataAtual, hora: horaAtual, fim: fimAtual, titulo: servicoAtual, local: localNaLinha(linha) ?? localAtual, origem, tipo: 'servico', funcao: /suplente/i.test(linha) ? 'Suplente' : undefined });
  }
  return out.sort((a, b) => a.data.localeCompare(b.data) || (a.hora ?? '').localeCompare(b.hora ?? ''));
}
