import { corDoMotivo } from '../lib/cores';
import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, DIAS_SEMANA, diffDays, fmtShort, MESES, weekday } from '../lib/dates';
import { dadoDoTotal, quantidade, type PlanoDisciplina, type PlanoModulo } from '../lib/engine';
import { aulasDe } from '../lib/horario';
import { ehGeral, ENSINOS, ensinoDe, type Estado, type ISODate } from '../lib/types';
import { fimDoMes, limitesDoCronograma, recortar } from './Gantt';
import { ZonaZoom } from './ZonaZoom';

interface Props {
  estado: Estado;
  planos: PlanoDisciplina[];
  hoje: ISODate;
  vista: 'linha' | 'lista';
  onAbrir: (disciplinaId: string, moduloId: string) => void;
}

/** Nome curto de um módulo, para dentro da barra: "9953", "Base 1", "Opc 3". */
function curto(pm: PlanoModulo): string {
  const c = pm.modulo.codigo;
  if (c && /^(UFCD|UC)/i.test(c)) return c.replace(/^(UFCD|UC)0*/i, '');
  if (c) return c.replace(/^OPCIONAL/i, 'Opc ').replace(/^BASE/i, 'Base ');
  return pm.modulo.nome.split(/\s+/).slice(0, 2).join(' ');
}

type Estado_ = 'decorrer' | 'comecar' | 'concluida' | 'sem';

function estadoDe(pm: PlanoModulo, hoje: ISODate): Estado_ {
  if (!pm.inicio) return 'sem';
  if (pm.fim! < hoje) return 'concluida';
  if (pm.inicio > hoje) return 'comecar';
  return 'decorrer';
}

/**
 * Cronograma no telemóvel, em duas vistas:
 * - Linha do tempo: o ano inteiro num ecrã, uma linha por disciplina, com as
 *   UC em sequência dentro da barra (tocar numa UC abre-a).
 * - Lista: um cartão por UC com o progresso, as horas e a próxima aula.
 */
export function CronogramaTelemovel({ estado, planos, hoje, vista, onAbrir }: Props) {
  const cal = estado.calendario;
  const { inicio, fim } = limitesDoCronograma(planos, cal);
  const calendario = useMemo(() => recortar(cal, inicio, fim), [cal, inicio, fim]);
  const dias = diffDays(inicio, fim) + 1;
  // Posição em % da largura: cabe sempre no ecrã, deitado ou de pé.
  // Zoom com os dedos (pinça) e deslize para o lado quando há zoom. "desvio" é
  // quanto da linha (em % da largura visível) ficou à esquerda, fora do ecrã.
  const [zoom, setZoom] = useState(1);
  const [desvio, setDesvio] = useState(0);
  const [largPx, setLargPx] = useState(360);
  const caixa = useRef<HTMLDivElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const atual = useRef({ zoom, desvio });
  atual.current = { zoom, desvio };
  const arrastou = useRef(false);
  const x = (iso: ISODate) => (diffDays(inicio, iso) / dias) * 100 * zoom - desvio;
  const larg = (a: ISODate, b: ISODate) => ((diffDays(a, b) + 1) / dias) * 100 * zoom;
  // Semanas: só quando há espaço para elas (cerca de 28 px por semana).
  const pxDia = (largPx * zoom) / dias;
  const segundas: ISODate[] = [];
  if (pxDia * 7 >= 28) for (let d = addDays(inicio, (7 - weekday(inicio)) % 7); d <= fim; d = addDays(d, 7)) segundas.push(d);

  useEffect(() => {
    const el = caixa.current;
    const c = corpo.current;
    if (!el || !c) return;
    const ro = new ResizeObserver(() => setLargPx(c.clientWidth));
    ro.observe(c);
    setLargPx(c.clientWidth);
    type Gesto = { modo: 'pinca' | 'talvez' | 'arrasto' | 'vertical'; d0: number; z0: number; o0: number; cx: number; x0: number; y0: number };
    let g: Gesto | null = null;
    const limita = (z: number, o: number) => Math.min(Math.max(o, 0), 100 * (z - 1));
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const inicio = (e: TouchEvent) => {
      const { zoom: z0, desvio: o0 } = atual.current;
      const r = c.getBoundingClientRect();
      if (e.touches.length === 2) {
        const mx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        g = { modo: 'pinca', d0: dist(e.touches), z0, o0, cx: ((mx - r.left) / r.width) * 100, x0: 0, y0: 0 };
        arrastou.current = true;
      } else if (e.touches.length === 1) {
        g = { modo: 'talvez', d0: 0, z0, o0, cx: 0, x0: e.touches[0].clientX, y0: e.touches[0].clientY };
        arrastou.current = false;
      }
    };
    const mexe = (e: TouchEvent) => {
      if (!g) return;
      const largura = c.getBoundingClientRect().width;
      if (g.modo === 'pinca' && e.touches.length === 2) {
        e.preventDefault();
        if (ges) return; // no Safari, a pinça vem pelos eventos "gesture"
        const z = Math.min(Math.max((g.z0 * dist(e.touches)) / g.d0, 1), 16);
        // O ponto entre os dedos fica no mesmo sítio.
        const ponto = (g.o0 + g.cx) / g.z0;
        setZoom(z);
        setDesvio(limita(z, ponto * z - g.cx));
        return;
      }
      if (e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - g.x0;
      const dy = e.touches[0].clientY - g.y0;
      if (g.modo === 'talvez' && Math.abs(dx) + Math.abs(dy) > 8) g.modo = g.z0 > 1 && Math.abs(dx) > Math.abs(dy) ? 'arrasto' : 'vertical';
      if (g.modo === 'arrasto') {
        e.preventDefault();
        arrastou.current = true;
        setDesvio(limita(g.z0, g.o0 - (dx / largura) * 100));
      }
    };
    const fim = (e: TouchEvent) => { if (e.touches.length === 0) g = null; };
    // iPhone/iPad: o Safari trata a pinça com eventos próprios ("gesture*") e
    // aumentava o ecrã todo. Aqui impede-se isso e a pinça mexe só no cronograma.
    let ges: { z0: number; o0: number; cx: number } | null = null;
    type GestoSafari = Event & { scale: number; clientX: number };
    const gInicio = (e: Event) => {
      e.preventDefault();
      const r = c.getBoundingClientRect();
      const { zoom: z0, desvio: o0 } = atual.current;
      ges = { z0, o0, cx: (((e as GestoSafari).clientX - r.left) / r.width) * 100 };
      arrastou.current = true;
    };
    const gMuda = (e: Event) => {
      e.preventDefault();
      if (!ges) return;
      const z = Math.min(Math.max(ges.z0 * (e as GestoSafari).scale, 1), 16);
      const ponto = (ges.o0 + ges.cx) / ges.z0;
      setZoom(z);
      setDesvio(limita(z, ponto * z - ges.cx));
    };
    const gFim = (e: Event) => { e.preventDefault(); ges = null; };
    el.addEventListener('touchstart', inicio, { passive: true });
    el.addEventListener('touchmove', mexe, { passive: false });
    el.addEventListener('touchend', fim);
    el.addEventListener('touchcancel', fim);
    el.addEventListener('gesturestart', gInicio, { passive: false });
    el.addEventListener('gesturechange', gMuda, { passive: false });
    el.addEventListener('gestureend', gFim, { passive: false });
    return () => {
      el.removeEventListener('gesturestart', gInicio);
      el.removeEventListener('gesturechange', gMuda);
      el.removeEventListener('gestureend', gFim);
      ro.disconnect();
      el.removeEventListener('touchstart', inicio);
      el.removeEventListener('touchmove', mexe);
      el.removeEventListener('touchend', fim);
      el.removeEventListener('touchcancel', fim);
    };
  }, [vista]);
  const meses: ISODate[] = [];
  for (let d = inicio; d <= fim; d = addDays(fimDoMes(d), 1)) meses.push(d);
  const hojeVisivel = hoje >= inicio && hoje <= fim;
  const varios = new Set(planos.map((p) => ensinoDe(p.disciplina))).size > 1;

  const proximaAula = (p: PlanoDisciplina, pm: PlanoModulo): string | null => {
    const s = pm.sessoes.find((x) => x.data >= hoje);
    if (!s) return null;
    const hora = aulasDe(p.disciplina, estado).filter((a) => a.dia === weekday(s.data)).map((a) => a.inicio)[0];
    return `${DIAS_SEMANA[weekday(s.data)].toLowerCase()} ${fmtShort(s.data)}${hora ? ` às ${hora.replace(':', 'h')}` : ''}`;
  };

  if (vista === 'lista') {
    return (
      <div className="ct-lista">
        <ZonaZoom ativa>
        {planos.map((p, idx) => {
          const d = p.disciplina;
          const ordem = { decorrer: 0, comecar: 1, sem: 2, concluida: 3 };
          const mods = [...p.modulos].sort((a, b) => ordem[estadoDe(a, hoje)] - ordem[estadoDe(b, hoje)]);
          return (
            <section key={d.id} className="ct-grupo" style={{ ['--cor' as string]: d.cor }}>
              {varios && (idx === 0 || ensinoDe(planos[idx - 1].disciplina) !== ensinoDe(d)) && (
                <h3 className="ct-ensino">Ensino {ENSINOS.find((e) => e.id === ensinoDe(d))!.nome.toLowerCase()}</h3>
              )}
              <h2 className="ct-disc">{d.turma} | {d.nome}</h2>
              {mods.map((pm) => {
                const est = estadoDe(pm, hoje);
                const pct = pm.totalTempos ? Math.round((pm.dados / pm.totalTempos) * 100) : 0;
                const prox = est !== 'concluida' ? proximaAula(p, pm) : null;
                const faltam = pm.totalTempos - pm.dados;
                return (
                  <button key={pm.modulo.id} className={'ct-cartao ' + est} onClick={() => onAbrir(d.id, pm.modulo.id)}>
                    <span className="ct-nome">{ehGeral(d) ? d.nome : <>{pm.modulo.codigo && <b>{pm.modulo.codigo} · </b>}{pm.modulo.nome}</>}</span>
                    <span className="ct-barra"><span style={{ width: `${pct}%` }} /></span>
                    <span className="ct-linha">
                      <strong>{pct}%</strong>
                      <span>{dadoDoTotal(pm.dados, pm.totalTempos, d, cal)}</span>
                    </span>
                    {pm.inicio && (
                      <span className="ct-linha muted">
                        <span>{fmtShort(pm.inicio)} → {fmtShort(pm.fim!)}</span>
                        {est !== 'concluida' && faltam > 0 && <span>faltam {quantidade(faltam, d, cal)}</span>}
                      </span>
                    )}
                    <span className="ct-estado">
                      {est === 'decorrer' ? 'A decorrer' : est === 'comecar' ? 'Por começar' : est === 'concluida' ? 'Concluída' : 'Sem aulas marcadas'}
                      {prox && ` · próxima aula ${prox}`}
                    </span>
                  </button>
                );
              })}
            </section>
          );
        })}
        </ZonaZoom>
      </div>
    );
  }

  return (
    <div className={'ct-linhas' + (segundas.length ? ' com-semanas' : '')} ref={caixa}>
      <div className="ct-cab">
        {segundas.map((d) => <span key={d} className="ct-semana" style={{ left: `${x(d)}%` }}>{Number(d.slice(8, 10))}</span>)}
        {meses.filter((m) => x(m) < 100 && x(m) + larg(m, fimDoMes(m) > fim ? fim : fimDoMes(m)) > 0).map((m) => (
          <span key={m} className="ct-mes" style={{ left: `${Math.max(x(m), 0)}%`, width: `${Math.max(0, x(m) + larg(m, fimDoMes(m) > fim ? fim : fimDoMes(m)) - Math.max(x(m), 0))}%` }}>
            {MESES[Number(m.slice(5, 7)) - 1]}
          </span>
        ))}
        {hojeVisivel && <span className="ct-hoje-pill" style={{ left: `${x(hoje)}%` }}>{fmtShort(hoje)}</span>}
      </div>
      <div className="ct-corpo" ref={corpo}>
        <div className="ct-fundo" aria-hidden>
          {segundas.map((d) => <span key={d} className="ct-grelha semana" style={{ left: `${x(d)}%` }} />)}
          {meses.map((m) => <span key={m} className="ct-grelha" style={{ left: `${x(m)}%` }} />)}
          {calendario.interrupcoes.map((i) => (
            <span key={i.id} className="ct-pausa" style={{ left: `${x(i.inicio)}%`, width: `${larg(i.inicio, i.fim)}%` }} />
          ))}
          {/* Dias sem aulas de todas as disciplinas, com a cor do motivo (como no computador). */}
          {(estado.ausencias ?? []).filter((a) => !a.disciplinaId && !a.conta && a.fim >= inicio && a.inicio <= fim).map((a) => (
            <span key={a.id} className="ct-ausencia" style={{ left: `${x(a.inicio)}%`, width: `${larg(a.inicio, a.fim)}%`, ['--motivo' as string]: corDoMotivo(a.nome) }} />
          ))}
          {hojeVisivel && <span className="ct-hoje" style={{ left: `${x(hoje)}%` }} />}
        </div>
        {planos.map((p, idx) => {
          const d = p.disciplina;
          const atual = p.modulos.find((pm) => estadoDe(pm, hoje) === 'decorrer') ?? p.modulos.find((pm) => estadoDe(pm, hoje) === 'comecar');
          const pctAtual = atual?.totalTempos ? Math.round((atual.dados / atual.totalTempos) * 100) : 0;
          return (
            <div key={d.id} className="ct-disciplina" style={{ ['--cor' as string]: d.cor }}>
              {varios && (idx === 0 || ensinoDe(planos[idx - 1].disciplina) !== ensinoDe(d)) && (
                <div className="ct-ensino">Ensino {ENSINOS.find((e) => e.id === ensinoDe(d))!.nome.toLowerCase()}</div>
              )}
              <div className="ct-rotulo">
                <strong>{d.turma} | {d.nome}</strong>
                {atual && !ehGeral(d) && <span> · {curto(atual)} {pctAtual}%</span>}
              </div>
              <div className="ct-pista">
                {p.modulos.filter((pm) => pm.inicio).map((pm, k) => {
                  const w = larg(pm.inicio!, pm.fim!);
                  const feito = pm.totalTempos ? (pm.dados / pm.totalTempos) * 100 : 0;
                  return (
                    <button
                      key={pm.modulo.id}
                      className={'ct-seg' + (k % 2 ? ' alt' : '')}
                      style={{ left: `${x(pm.inicio!)}%`, width: `${w}%` }}
                      onClick={() => { if (arrastou.current) { arrastou.current = false; return; } onAbrir(d.id, pm.modulo.id); }}
                      aria-label={`${pm.modulo.codigo ?? ''} ${pm.modulo.nome}: ${fmtShort(pm.inicio!)} a ${fmtShort(pm.fim!)}`}
                    >
                      <span className="ct-feito" style={{ width: `${feito}%` }} />
                      {/* Se a UC começa antes da parte visível, o nome acompanha o início do ecrã. */}
                      {!ehGeral(d) && <span className="ct-seg-nome" style={{ marginLeft: `${(Math.max(0, -x(pm.inicio!)) / w) * 100}%` }}>{curto(pm)}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {zoom > 1.05 && (
        <div className="ct-reset-caixa">
          <button className="ct-reset" onClick={() => { setZoom(1); setDesvio(0); }}>Ver o ano inteiro</button>
        </div>
      )}
      <p className="ct-legenda">
        {calendario.interrupcoes.map((i) => `${i.nome} ${fmtShort(i.inicio)}–${fmtShort(i.fim)}`).join(' · ')}
        {calendario.interrupcoes.length ? ' · ' : ''}Tocar numa UC abre o pormenor. Dois dedos: aproximar ou afastar.
      </p>
    </div>
  );
}

