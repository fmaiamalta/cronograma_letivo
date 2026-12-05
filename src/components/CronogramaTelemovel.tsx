import { useMemo } from 'react';
import { addDays, DIAS_SEMANA, diffDays, fmtShort, MESES, weekday } from '../lib/dates';
import { dadoDoTotal, quantidade, type PlanoDisciplina, type PlanoModulo } from '../lib/engine';
import { aulasDe } from '../lib/horario';
import { ehGeral, ENSINOS, ensinoDe, type Estado, type ISODate } from '../lib/types';
import { fimDoMes, limitesDoCronograma, recortar } from './Gantt';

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
  const x = (iso: ISODate) => (diffDays(inicio, iso) / dias) * 100;
  const larg = (a: ISODate, b: ISODate) => ((diffDays(a, b) + 1) / dias) * 100;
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
      </div>
    );
  }

  return (
    <div className="ct-linhas">
      <div className="ct-cab">
        {meses.map((m) => (
          <span key={m} className="ct-mes" style={{ left: `${x(m)}%`, width: `${larg(m, fimDoMes(m) > fim ? fim : fimDoMes(m))}%` }}>
            {MESES[Number(m.slice(5, 7)) - 1]}
          </span>
        ))}
        {hojeVisivel && <span className="ct-hoje-pill" style={{ left: `${x(hoje)}%` }}>{fmtShort(hoje)}</span>}
      </div>
      <div className="ct-corpo">
        <div className="ct-fundo" aria-hidden>
          {meses.map((m) => <span key={m} className="ct-grelha" style={{ left: `${x(m)}%` }} />)}
          {calendario.interrupcoes.map((i) => (
            <span key={i.id} className="ct-pausa" style={{ left: `${x(i.inicio)}%`, width: `${larg(i.inicio, i.fim)}%` }} />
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
                      onClick={() => onAbrir(d.id, pm.modulo.id)}
                      aria-label={`${pm.modulo.codigo ?? ''} ${pm.modulo.nome}: ${fmtShort(pm.inicio!)} a ${fmtShort(pm.fim!)}`}
                    >
                      <span className="ct-feito" style={{ width: `${feito}%` }} />
                      {!ehGeral(d) && <span className="ct-seg-nome">{curto(pm)}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <p className="ct-legenda">
        {calendario.interrupcoes.map((i) => `${i.nome} ${fmtShort(i.inicio)}–${fmtShort(i.fim)}`).join(' · ')}
        {calendario.interrupcoes.length ? ' · ' : ''}Tocar numa UC abre o pormenor.
      </p>
    </div>
  );
}

