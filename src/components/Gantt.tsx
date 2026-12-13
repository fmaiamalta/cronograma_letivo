import { useEffect, useMemo, useRef, useState } from 'react';
import { corDoMotivo } from '../lib/cores';
import { addDays, diffDays, fmtLong, fmtShort, MESES, weekday } from '../lib/dates';
import { dadoDoTotal, quantidade, type PlanoDisciplina, type PlanoModulo } from '../lib/engine';
import type { Ausencia, CalendarioEscolar, ISODate, PeriodoTurma } from '../lib/types';
import { COMPONENTES, ehGeral, ENSINOS, ensinoDe, tiraODia } from '../lib/types';

interface Props {
  calendario: CalendarioEscolar;
  planos: PlanoDisciplina[];
  periodosTurma: PeriodoTurma[];
  ausencias: Ausencia[];
  hoje: ISODate;
  pxDia: number;
  /** Tablet: zoom com os dedos (novo valor de pixels por dia). */
  onZoom?: (px: number) => void;
  onAbrir: (disciplinaId: string, moduloId: string) => void;
}

function larguraRotulo(): number {
  return typeof window !== 'undefined' && window.innerWidth < 760 ? 150 : 220;
}

export function primeiroDoMes(iso: ISODate): ISODate {
  return iso.slice(0, 8) + '01';
}

export function fimDoMes(iso: ISODate): ISODate {
  const [y, m] = iso.split('-').map(Number);
  const prox = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return addDays(prox, -1);
}

/**
 * Meses a mostrar: do primeiro ao último mês com aulas (ou tarefas) das
 * disciplinas à vista. Se tudo acaba em abril, maio e junho ficam de fora.
 */
export function limitesDoCronograma(planos: PlanoDisciplina[], cal: CalendarioEscolar): { inicio: ISODate; fim: ISODate } {
  const fimAno = planos.reduce((m, p) => (p.fim > m ? p.fim : m), Object.values(cal.fimPorAno).reduce((a, b) => (b! > a! ? b : a))!);
  const datas = planos
    .flatMap((p) => p.modulos.flatMap((pm) => [pm.inicio, pm.fim, ...pm.modulo.tarefas.flatMap((t) => [t.data, t.fim])]))
    .filter((d): d is ISODate => !!d)
    .sort();
  return { inicio: primeiroDoMes(datas[0] ?? cal.inicio), fim: fimDoMes(datas[datas.length - 1] ?? fimAno) };
}

/** Calendário só com as interrupções e feriados que caem entre "inicio" e "fim" (cortadas nas pontas). */
export function recortar(cal: CalendarioEscolar, inicio: ISODate, fim: ISODate): CalendarioEscolar {
  return {
    ...cal,
    interrupcoes: cal.interrupcoes
      .filter((i) => i.fim >= inicio && i.inicio <= fim)
      .map((i) => ({ ...i, inicio: i.inicio < inicio ? inicio : i.inicio, fim: i.fim > fim ? fim : i.fim })),
    feriados: cal.feriados.filter((f) => f.data >= inicio && f.data <= fim),
  };
}

/** Separa as aulas de um módulo em troços, partidos por interrupções e períodos sem aulas. */
export function trocos(pm: PlanoModulo, quebras: { inicio: ISODate; fim: ISODate }[]): [ISODate, ISODate][] {
  const out: [ISODate, ISODate][] = [];
  const s = pm.sessoes;
  if (!s.length) return out;
  let ini = s[0].data;
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1].data;
    const b = s[i].data;
    if (quebras.some((q) => q.inicio > a && q.inicio < b)) {
      out.push([ini, a]);
      ini = b;
    }
  }
  out.push([ini, s[s.length - 1].data]);
  return out;
}

/** Tudo o que parte a linha de uma disciplina: interrupções, períodos da turma, faltas e dias sem aula. */
export function quebrasDe(cal: CalendarioEscolar, periodos: PeriodoTurma[], ausencias: Ausencia[], diasSemAula: ISODate[], disciplinaId?: string): { inicio: ISODate; fim: ISODate }[] {
  return [...cal.interrupcoes, ...periodos, ...ausencias.filter((a) => tiraODia(a, disciplinaId)), ...diasSemAula.map((d) => ({ inicio: d, fim: d }))];
}

interface Etiqueta {
  chave: string;
  texto: string;
  left: number;
}

/**
 * Datas de início e fim de cada troço. Num troço curto vai uma só etiqueta
 * ("12/02–15/02"). Se uma etiqueta tapar a anterior, desliza para a direita.
 */
function etiquetasTrocos(lista: [ISODate, ISODate][], x: (d: ISODate) => number, pxDia: number): Etiqueta[] {
  const largura = (t: string) => t.length * 6.3 + 10; // estimativa para 0.66rem em negrito
  const brutas: { chave: string; texto: string; left: number }[] = [];
  for (const [a, b] of lista) {
    const ini = x(a);
    const fim = x(b) + pxDia;
    if (a === b || fim - ini < 76) {
      const texto = a === b ? fmtShort(a) : `${fmtShort(a)}–${fmtShort(b)}`;
      brutas.push({ chave: a, texto, left: (ini + fim) / 2 - largura(texto) / 2 });
    } else {
      brutas.push({ chave: a, texto: fmtShort(a), left: ini });
      brutas.push({ chave: a + 'f', texto: fmtShort(b), left: fim - largura(fmtShort(b)) });
    }
  }
  let ultimoFim = -Infinity;
  return brutas.map((e) => {
    const left = Math.max(e.left, ultimoFim + 3);
    ultimoFim = left + largura(e.texto);
    return { ...e, left };
  });
}

export function Gantt({ calendario: calendarioTodo, planos, periodosTurma, ausencias: ausenciasTodas, hoje, pxDia: pxZoom, onZoom, onAbrir }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [LARGURA_ROTULO, setRotulo] = useState(larguraRotulo);
  useEffect(() => {
    const f = () => setRotulo(larguraRotulo());
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);

  const { inicio, fim } = limitesDoCronograma(planos, calendarioTodo);
  const calendario = recortar(calendarioTodo, inicio, fim);
  const ausencias = ausenciasTodas.filter((a) => a.fim >= inicio && a.inicio <= fim);
  const dias = diffDays(inicio, fim) + 1;
  // Com menos meses à vista, as barras alargam até ocupar o espaço disponível.
  const [disponivel, setDisponivel] = useState(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const medir = () => setDisponivel(el.clientWidth);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [planos.length > 0]);
  // Altura: o cronograma ocupa o resto do ecrã; só o conteúdo dele desliza, a página fica parada.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ajustar = () => {
      // No computador só o <main> desliza; mede-se dentro dele.
      const cx = el.closest('main') ?? document.documentElement;
      const topoCx = cx === document.documentElement ? 0 : cx.getBoundingClientRect().top;
      const topo = el.getBoundingClientRect().top - topoCx + cx.scrollTop;
      el.style.maxHeight = `${Math.max(320, cx.clientHeight - topo - 24)}px`;
      // O que ainda sobrar por baixo (legenda, créditos) tira-se à altura do cronograma.
      const sobra = cx.scrollHeight - cx.clientHeight;
      if (sobra > 0) el.style.maxHeight = `${Math.max(320, el.clientHeight - sobra)}px`;
    };
    ajustar();
    window.addEventListener('resize', ajustar);
    const ro = new ResizeObserver(ajustar);
    if (el.parentElement) ro.observe(el.parentElement);
    return () => { window.removeEventListener('resize', ajustar); ro.disconnect(); };
  }, [planos.length > 0]);
  const pxDia = Math.max(pxZoom, (disponivel - LARGURA_ROTULO - 2) / dias);
  const largura = dias * pxDia;
  const x = (iso: ISODate) => diffDays(inicio, iso) * pxDia;

  const meses = useMemo(() => {
    const out: { iso: ISODate; nome: string }[] = [];
    for (let d = inicio; d <= fim; d = addDays(fimDoMes(d), 1)) out.push({ iso: d, nome: MESES[Number(d.slice(5, 7)) - 1] });
    return out;
  }, [inicio, fim]);

  const hojeVisivel = hoje >= inicio && hoje <= fim;

  // Dias no cabeçalho: com zoom, todos os dias úteis; mais apertado, só as segundas-feiras.
  const modoDias = pxDia >= 16 ? 'todos' : pxDia >= 4 ? 'segundas' : null;
  const diasCab = useMemo(() => {
    if (!modoDias) return [];
    const out: { iso: ISODate; n: number }[] = [];
    for (let d = inicio; d <= fim; d = addDays(d, 1)) {
      const w = weekday(d);
      if (modoDias === 'todos' ? w < 5 : w === 0) out.push({ iso: d, n: Number(d.slice(8, 10)) });
    }
    return out;
  }, [inicio, fim, modoDias]);

  // Tablet (ecrã de toque): os nomes ficam numa coluna fixa e só as barras andam,
  // arrastadas com o dedo; a pinça aproxima e afasta. (No Safari, "sticky" a
  // deslizar para o lado não segura a coluna dos nomes.)
  // Em todos os aparelhos (no computador o "sticky" também tremia a deslizar para o lado).
  const toque = true;
  const visivel = Math.max(0, disponivel - LARGURA_ROTULO - 2);
  const maxDesvio = Math.max(0, largura - visivel);
  const desvio = useRef(0);
  const porFixar = useRef<{ dia: number; fx: number } | null>(null);
  // Valores atuais para os gestos: os ouvintes ficam ligados durante toda a pinça
  // (se fossem religados a cada passo do zoom, o gesto perdia-se e o zoom andava aos saltos).
  const vivo = useRef({ pxDia, maxDesvio, onZoom });
  vivo.current = { pxDia, maxDesvio, onZoom };
  const aplicarDesvio = (v: number) => {
    desvio.current = Math.min(Math.max(v, 0), vivo.current.maxDesvio);
    scroller.current?.style.setProperty('--desvio', `${desvio.current}px`);
  };

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (toque) {
      // Depois de uma pinça, o dia que estava entre os dedos fica no mesmo sítio.
      if (porFixar.current) { aplicarDesvio(porFixar.current.dia * pxDia - porFixar.current.fx); porFixar.current = null; return; }
      if (hojeVisivel) aplicarDesvio(x(hoje) - visivel / 3); else aplicarDesvio(desvio.current);
      return;
    }
    if (!hojeVisivel) return;
    // Deixa o dia de hoje a um terço da zona visível das barras.
    el.scrollLeft = Math.max(0, x(hoje) - (el.clientWidth - LARGURA_ROTULO) / 3);
    // Só ao abrir e quando muda o zoom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pxDia, LARGURA_ROTULO, toque, visivel]);

  useEffect(() => {
    const el = scroller.current;
    if (!el || !toque) return;
    const r0 = () => el.getBoundingClientRect().left + LARGURA_ROTULO;
    type G = { modo: 'talvez' | 'arrasto' | 'vertical' | 'pinca'; x0: number; y0: number; o0: number; d0: number; px0: number };
    let g: G | null = null;
    let safari = false;
    let quadro = 0;
    let pendente = 0;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    // Um redesenho por quadro do ecrã, com o valor mais recente.
    const pinca = (escala: number, fxPagina: number, px0: number, o0: number) => {
      const fx = fxPagina - r0();
      pendente = Math.min(Math.max(px0 * escala, 1), 40);
      porFixar.current = { dia: (o0 + fx) / px0, fx };
      if (!quadro) quadro = requestAnimationFrame(() => { quadro = 0; vivo.current.onZoom?.(pendente); });
    };
    const comeca = (e: TouchEvent) => {
      if (e.touches.length === 2) g = { modo: 'pinca', x0: 0, y0: 0, o0: desvio.current, d0: dist(e.touches), px0: vivo.current.pxDia };
      else if (e.touches.length === 1) g = { modo: 'talvez', x0: e.touches[0].clientX, y0: e.touches[0].clientY, o0: desvio.current, d0: 0, px0: vivo.current.pxDia };
    };
    const mexe = (e: TouchEvent) => {
      if (!g) return;
      if (g.modo === 'pinca' && e.touches.length === 2) {
        e.preventDefault();
        if (!safari) pinca(dist(e.touches) / g.d0, (e.touches[0].clientX + e.touches[1].clientX) / 2, g.px0, g.o0);
        return;
      }
      if (e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - g.x0, dy = e.touches[0].clientY - g.y0;
      if (g.modo === 'talvez' && Math.abs(dx) + Math.abs(dy) > 8) g.modo = Math.abs(dx) > Math.abs(dy) ? 'arrasto' : 'vertical';
      if (g.modo === 'arrasto') { e.preventDefault(); aplicarDesvio(g.o0 - dx); }
    };
    const acaba = (e: TouchEvent) => { if (e.touches.length === 0) g = null; };
    type GS = Event & { scale: number; clientX: number };
    let gs: { o0: number; px0: number } | null = null;
    const gInicio = (e: Event) => { e.preventDefault(); safari = true; gs = { o0: desvio.current, px0: vivo.current.pxDia }; };
    const gMuda = (e: Event) => { e.preventDefault(); if (gs) pinca((e as GS).scale, (e as GS).clientX, gs.px0, gs.o0); };
    const gFim = (e: Event) => { e.preventDefault(); gs = null; };
    // Trackpad / rato: deslizar para o lado (ou Shift + roda); pinça no trackpad (Ctrl + roda) aproxima.
    const roda = (e: WheelEvent) => {
      if (e.ctrlKey) {
        e.preventDefault();
        const px = vivo.current.pxDia;
        const alvo = Math.min(Math.max((quadro ? pendente : px) * Math.exp(-e.deltaY / 120), 1), 40);
        pinca(alvo / px, e.clientX, px, desvio.current);
        return;
      }
      const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
      if (dx) { e.preventDefault(); aplicarDesvio(desvio.current + dx); }
    };
    // Rato: arrastar as barras para o lado.
    let rato: { x0: number; o0: number; mexeu: boolean } | null = null;
    const ratoBaixo = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const alvo = e.target as HTMLElement;
      if (alvo.closest('button, a, input, .gantt-label')) return;
      rato = { x0: e.clientX, o0: desvio.current, mexeu: false };
    };
    const ratoMexe = (e: PointerEvent) => {
      if (!rato) return;
      const dx = e.clientX - rato.x0;
      if (!rato.mexeu && Math.abs(dx) < 4) return;
      rato.mexeu = true;
      el.classList.add('a-arrastar');
      aplicarDesvio(rato.o0 - dx);
    };
    const ratoCima = () => { rato = null; el.classList.remove('a-arrastar'); };
    el.addEventListener('pointerdown', ratoBaixo);
    window.addEventListener('pointermove', ratoMexe);
    window.addEventListener('pointerup', ratoCima);
    el.addEventListener('touchstart', comeca, { passive: true });
    el.addEventListener('touchmove', mexe, { passive: false });
    el.addEventListener('touchend', acaba);
    el.addEventListener('gesturestart', gInicio, { passive: false });
    el.addEventListener('gesturechange', gMuda, { passive: false });
    el.addEventListener('gestureend', gFim, { passive: false });
    el.addEventListener('wheel', roda, { passive: false });
    return () => {
      el.removeEventListener('touchstart', comeca);
      el.removeEventListener('touchmove', mexe);
      el.removeEventListener('touchend', acaba);
      el.removeEventListener('gesturestart', gInicio);
      el.removeEventListener('gesturechange', gMuda);
      el.removeEventListener('gestureend', gFim);
      el.removeEventListener('wheel', roda);
      el.removeEventListener('pointerdown', ratoBaixo);
      window.removeEventListener('pointermove', ratoMexe);
      window.removeEventListener('pointerup', ratoCima);
      cancelAnimationFrame(quadro);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toque, LARGURA_ROTULO]);

  if (!planos.length) return null;

  return (
    <div className={'gantt' + (toque ? ' toque' : '') + (modoDias ? ' com-dias' : '')} ref={scroller} style={{ ['--rotulo' as string]: `${LARGURA_ROTULO}px`, ['--visivel' as string]: `${visivel}px` }}>
      <div className="gantt-inner" style={{ width: toque ? LARGURA_ROTULO + visivel : LARGURA_ROTULO + largura }}>
        <div className="gantt-head">
          <div className="gantt-label gantt-corner">{calendario.anoLetivo}</div>
          <div className="gantt-track" style={{ width: largura }}>
            {meses.map((m) => (
              <div key={m.iso} className="gantt-month" style={{ left: x(m.iso), width: (diffDays(m.iso, fimDoMes(m.iso)) + 1) * pxDia }}>
                {m.nome}
              </div>
            ))}
            {calendario.interrupcoes.map((i) => {
              const ini = x(i.inicio);
              const larg = (diffDays(i.inicio, i.fim) + 1) * pxDia;
              const titulo = `${i.nome}: ${fmtLong(i.inicio)} a ${fmtLong(i.fim)}`;
              // Faixa estreita: uma só etiqueta ao centro; larga: uma em cada ponta.
              return larg >= 90 ? (
                <span key={i.id} title={titulo}>
                  <span className="gantt-date gantt-break-date" style={{ left: ini }}>{fmtShort(i.inicio)}</span>
                  <span className="gantt-date gantt-break-date end" style={{ left: ini + larg }}>{fmtShort(i.fim)}</span>
                </span>
              ) : (
                <span key={i.id} className="gantt-date gantt-break-date mid" style={{ left: ini + larg / 2 }} title={titulo}>
                  {fmtShort(i.inicio)}–{fmtShort(i.fim)}
                </span>
              );
            })}
            {diasCab.map((d) => (
              <span key={d.iso} className={'gantt-dia' + (modoDias === 'segundas' ? ' semana' : '')} style={{ left: x(d.iso), width: modoDias === 'todos' ? pxDia : 5 * pxDia }}>{d.n}</span>
            ))}
            {hojeVisivel && (
              <div className="gantt-today-pill" style={{ left: x(hoje) + pxDia / 2 }}>
                Hoje {fmtShort(hoje)}
              </div>
            )}
          </div>
        </div>

        <div className="gantt-body">
          <div className="gantt-overlay" style={{ left: LARGURA_ROTULO, width: largura }} aria-hidden>
            {meses.map((m) => (
              <div key={m.iso} className="gantt-gridline" style={{ left: x(m.iso) }} />
            ))}
            {calendario.interrupcoes.map((i) => (
              <div key={i.id} className="gantt-break" style={{ left: x(i.inicio), width: (diffDays(i.inicio, i.fim) + 1) * pxDia }}>
                <span>{i.nome}</span>
              </div>
            ))}
            {ausencias.filter((a) => !a.disciplinaId && !a.conta).map((a) => (
              <div key={a.id} className="gantt-ausencia" style={{ left: x(a.inicio), width: (diffDays(a.inicio, a.fim) + 1) * pxDia, ['--motivo' as string]: corDoMotivo(a.nome) }} title={`${a.nome}: ${a.inicio === a.fim ? fmtLong(a.inicio) : `${fmtLong(a.inicio)} a ${fmtLong(a.fim)}`}`} />
            ))}
            {calendario.feriados.map((f) => (
              <div key={f.id} className="gantt-holiday" title={`${f.nome} (${fmtLong(f.data)})`} style={{ left: x(f.data) + pxDia / 2 }} />
            ))}
            {hojeVisivel && <div className="gantt-today" style={{ left: x(hoje) + pxDia / 2 }} />}
          </div>

          {planos.map((p, idx) => {
            const d = p.disciplina;
            const periodos = periodosTurma
              .filter((pt) => pt.turma === d.turma && pt.fim >= inicio && pt.inicio <= fim)
              .map((pt) => ({ ...pt, inicio: pt.inicio < inicio ? inicio : pt.inicio, fim: pt.fim > fim ? fim : pt.fim }));
            const quebras = quebrasDe(calendario, periodos, ausencias, d.diasSemAula, d.id);
            const comp = COMPONENTES.find((c) => c.id === d.componente)?.nome;
            const falta = p.temposNecessarios - p.temposDisponiveis;
            // Ensino geral: a disciplina é uma só linha, sem cabeçalho de grupo.
            const geral = ehGeral(d);
            return (
              <section key={d.id} className={'gantt-group' + (geral ? ' geral' : '')} style={{ ['--cor' as string]: d.cor }}>
                {/* Linha grossa a separar os tipos de ensino, quando há mais do que um. */}
                {new Set(planos.map((x) => ensinoDe(x.disciplina))).size > 1 && (idx === 0 || ensinoDe(planos[idx - 1].disciplina) !== ensinoDe(d)) && (
                  <div className="gantt-ensino">
                    <span className="gantt-label">Ensino {ENSINOS.find((e) => e.id === ensinoDe(d))!.nome.toLowerCase()}</span>
                  </div>
                )}
                {!geral && <div className="gantt-row gantt-row-group">
                  <div className="gantt-label">
                    <strong>{d.turma} | {d.nome}</strong>
                    <small>{comp}{falta > 0 && <span className="warn"> · faltam {quantidade(falta, d, calendario)}</span>}</small>
                  </div>
                  <div className="gantt-track" style={{ width: largura }} />
                </div>}
                {p.modulos.length === 0 && (
                  <div className="gantt-row">
                    <div className="gantt-label gantt-mod gantt-vazia">
                      {geral && <span className="mod-name"><strong>{d.turma} | {d.nome}</strong></span>}
                      <small>Sem módulos: acrescentar em Disciplinas.</small>
                    </div>
                    <div className="gantt-track" style={{ width: largura }} />
                  </div>
                )}
                {p.modulos.map((pm) => {
                  const m = pm.modulo;
                  const pct = pm.totalTempos ? Math.round((pm.dados / pm.totalTempos) * 100) : 0;
                  return (
                    <div className="gantt-row" key={m.id}>
                      <button className="gantt-label gantt-mod" onClick={() => onAbrir(d.id, m.id)}>
                        <span className="mod-name">{geral ? <strong>{d.turma} | {d.nome}</strong> : <>{m.codigo ? `${m.codigo} · ` : ''}{m.nome}</>}</span>
                        <small>
                          {pm.inicio ? `${fmtLong(pm.inicio)} a ${fmtLong(pm.fim!)}` : 'sem aulas marcadas'} | {quantidade(pm.totalTempos, d, calendario)}
                        </small>
                        {pm.inicio && <small className="mod-dado">Dadas {dadoDoTotal(pm.dados, pm.totalTempos, d, calendario)}</small>}
                        <span className="mod-progress" aria-label={`${pct}% dado`}>
                          <span style={{ width: `${pct}%` }} />
                        </span>
                        {pm.emFalta > 0 && <small className="warn">Não cabe: faltam {quantidade(pm.emFalta, d, calendario)}</small>}
                      </button>
                      <div className="gantt-track" style={{ width: largura }}>
                        {periodos.map((pt) => (
                          <div key={pt.id} className="gantt-turma-block" style={{ left: x(pt.inicio), width: (diffDays(pt.inicio, pt.fim) + 1) * pxDia }} title={`${pt.nome}: ${fmtLong(pt.inicio)} a ${fmtLong(pt.fim)}`}>
                            <span>{pt.nome}</span>
                          </div>
                        ))}
                        {trocos(pm, quebras).map(([a, b]) => {
                          // Barra contínua de a até ao fim do dia b; a parte já dada fica mais forte.
                          const ini = x(a);
                          const fimX = x(b) + pxDia;
                          const corte = Math.min(Math.max(x(hoje) + pxDia, ini), fimX);
                          const aulas = pm.sessoes.filter((s) => s.data >= a && s.data <= b).length;
                          const titulo = `${fmtLong(a)} a ${fmtLong(b)} · ${aulas} ${aulas === 1 ? 'aula' : 'aulas'}`;
                          return (
                            <div key={a} className="gantt-bar" style={{ left: ini, width: fimX - ini }} title={titulo}>
                              {corte > ini && <span className="gantt-bar-done" style={{ width: corte - ini }} />}
                            </div>
                          );
                        })}
                        {etiquetasTrocos(trocos(pm, quebras), x, pxDia).map((e) => (
                          <span key={e.chave} className="gantt-date" style={{ left: e.left }}>{e.texto}</span>
                        ))}
                        {m.tarefas.filter((t) => t.data).map((t) => {
                          const estado = t.feita ? ' done' : (t.fim ?? t.data!) < hoje ? ' late' : '';
                          const titulo = `${t.feita ? '✓ ' : ''}${t.titulo} (${fmtLong(t.data!)}${t.fim ? ` a ${fmtLong(t.fim)}` : ''})${t.descricao ? `\n${t.descricao}` : ''}`;
                          // Tarefa com período: faixa entre o início e o fim; de um dia: losango.
                          return t.fim ? (
                            <button
                              key={t.id}
                              className={'gantt-task-range' + estado}
                              style={{ left: x(t.data!), width: Math.max(pxDia, x(t.fim) + pxDia - x(t.data!)) }}
                              title={titulo}
                              onClick={() => onAbrir(d.id, m.id)}
                              aria-label={`Tarefa: ${t.titulo}`}
                            />
                          ) : (
                            <button
                              key={t.id}
                              className={'gantt-task' + estado}
                              style={{ left: x(t.data!) + pxDia / 2 }}
                              title={titulo}
                              onClick={() => onAbrir(d.id, m.id)}
                              aria-label={`Tarefa: ${t.titulo}`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
