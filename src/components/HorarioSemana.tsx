import { disciplinaDaTurma } from '../lib/cores';
import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, DIAS_SEMANA, uid, weekday } from '../lib/dates';
import { pausaNoDia, type PlanoDisciplina } from '../lib/engine';
import { ZonaZoom } from './ZonaZoom';
import { ReuniaoForm } from './ReunioesView';
import { blocosDoEstado, ehAula, faixas, horasDosTempos, semAulaNoBloco, minutos, nomeTurmas, sigla, somarMinutos } from '../lib/horario';
import { MOTIVOS_AUSENCIA, type Ausencia, type Bloco, type Estado, type ISODate, type Reuniao } from '../lib/types';
import { EscolherMotivo, nomeDoMotivo } from './Ausencias';

interface Props {
  estado: Estado;
  planos: PlanoDisciplina[];
  hoje: ISODate;
  telemovel: boolean;
  atualizar: (f: (e: Estado) => Estado) => void;
  onAbrir: (disciplinaId: string, moduloId: string) => void;
  /** Sem horário: leva às Disciplinas, onde se põem as aulas. */
  onIrDisciplinas: () => void;
  onExportar: () => void;
}

const DIAS_EXTENSO = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const MESES_EXTENSO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Segunda-feira da semana a mostrar; ao fim de semana, a seguinte. */
function segundaDe(iso: ISODate): ISODate {
  const d = weekday(iso);
  return d >= 5 ? addDays(iso, 7 - d) : addDays(iso, -d);
}

function intervaloSemana(seg: ISODate, dias: number): string {
  const fim = addDays(seg, dias - 1);
  const [, m1, d1] = seg.split('-').map(Number);
  const [, m2, d2] = fim.split('-').map(Number);
  const mes = (m: number) => MESES_EXTENSO[m - 1];
  return m1 === m2 ? `${d1} a ${d2} de ${mes(m1)}` : `${d1} de ${mes(m1)} a ${d2} de ${mes(m2)}`;
}

/** "16–20 nov" ou "30 nov–4 dez" (telemóvel). */
function intervaloCurto(seg: ISODate, dias: number): string {
  const fim = addDays(seg, dias - 1);
  const [, m1, d1] = seg.split('-').map(Number);
  const [, m2, d2] = fim.split('-').map(Number);
  const mes = (m: number) => MESES_EXTENSO[m - 1].slice(0, 3);
  return m1 === m2 ? `${d1}–${d2} ${mes(m1)}` : `${d1} ${mes(m1)}–${d2} ${mes(m2)}`;
}

/** Grelha da semana, só para consulta: as aulas vêm das Disciplinas. */
export function HorarioSemana({ estado, planos, hoje, telemovel, atualizar, onAbrir, onIrDisciplinas, onExportar }: Props) {
  const blocos = useMemo(() => blocosDoEstado(estado), [estado]);
  const [segunda, setSegunda] = useState(() => segundaDe(hoje));
  // Marcação feita no próprio horário (serviço ou reunião que é só dito): tocar num espaço livre.
  const [marcacao, setMarcacao] = useState<Reuniao | null>(null);
  // Telemóvel: deslizar o dedo para o lado muda de semana (as setas continuam).
  const grelha = useRef<HTMLDivElement>(null);
  const [entrada, setEntrada] = useState<'' | 'da-direita' | 'da-esquerda'>('');
  useEffect(() => {
    const el = grelha.current;
    if (!telemovel || !el) return;
    let ini: { x: number; y: number; t: number } | null = null;
    const comeca = (e: TouchEvent) => { ini = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() } : null; };
    const acaba = (e: TouchEvent) => {
      if (!ini || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - ini.x;
      const dy = e.changedTouches[0].clientY - ini.y;
      const rapido = Date.now() - ini.t < 700;
      ini = null;
      // Com zoom, o dedo serve para deslizar dentro do quadro, não para mudar de semana.
      const zona = el.closest('.zona-zoom') as HTMLElement | null;
      if (zona && zona.scrollWidth > zona.clientWidth + 2) return;
      if (!rapido || Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      setSegunda((s) => addDays(s, dx < 0 ? 7 : -7));
      setEntrada(dx < 0 ? 'da-direita' : 'da-esquerda');
    };
    el.addEventListener('touchstart', comeca, { passive: true });
    el.addEventListener('touchend', acaba, { passive: true });
    return () => { el.removeEventListener('touchstart', comeca); el.removeEventListener('touchend', acaba); };
  }, [telemovel, blocos.length, segunda]);
  const turmasApp = [...new Set(estado.disciplinas.map((d) => d.turma).filter(Boolean))].sort();
  const novaMarcacao = (data: ISODate, ev: React.MouseEvent<HTMLDivElement>) => {
    if (ev.target !== ev.currentTarget) return;
    const y = ev.clientY - ev.currentTarget.getBoundingClientRect().top;
    const m = inicioMin + y / pxMin;
    // Encaixa na hora de início de tempo mais próxima antes do toque (ou na meia hora).
    const tempos = horasDosTempos(estado).map(minutos).filter((h) => h <= m);
    const ini = tempos.length && m - tempos[tempos.length - 1] < 60 ? tempos[tempos.length - 1] : Math.floor(m / 30) * 30;
    const hh = `${String(Math.floor(ini / 60)).padStart(2, '0')}:${String(ini % 60).padStart(2, '0')}`;
    setMarcacao({ id: uid(), data, hora: hh, fim: somarMinutos(hh, estado.calendario.minutosPorTempo), titulo: 'Vigilância', tipo: 'servico' });
  };
  const gravarMarcacao = (r: Reuniao) => {
    atualizar((e) => {
      const l = e.reunioes ?? [];
      return { ...e, reunioes: l.some((x) => x.id === r.id) ? l.map((x) => (x.id === r.id ? r : x)) : [...l, r] };
    });
    setMarcacao(null);
  };
  // Reuniões desta semana com hora: entram na grelha como blocos (1 h se não se souber o fim).
  const reunioesSemana = (estado.reunioes ?? [])
    .filter((r) => r.hora && r.data >= segunda && r.data <= addDays(segunda, 5))
    .map((r): Bloco & { servico?: boolean } => ({ id: `r:${r.id}`, dia: weekday(r.data), inicio: r.hora!, fim: r.fim ?? somarMinutos(r.hora!, 60), titulo: r.titulo, turmas: r.turma ? [r.turma] : [], sala: r.local, servico: r.tipo === 'servico' }));
  // Lado a lado só com o que se vê: nos dias de interrupção ou feriado não há aulas.
  const visiveisSemana = blocos.filter((b) => !pausaNoDia(estado.calendario, addDays(segunda, b.dia)));
  const lado = faixas([...visiveisSemana, ...reunioesSemana]);
  // Aula tocada: dia, hora, turma e sala (como no horário da escola).
  const [detalhe, setDetalhe] = useState<{ bloco: Bloco; data: ISODate } | null>(null);
  // "Não houve aula", no cartão da aula.
  const [marcar, setMarcar] = useState<{ motivo: string; outro: string; todos: boolean; conta: boolean } | null>(null);
  const fecharDetalhe = () => { setDetalhe(null); setMarcar(null); };

  const dias = blocos.some((b) => b.dia === 5) ? 6 : 5;
  const datas = Array.from({ length: dias }, (_, i) => addDays(segunda, i));
  const todos = [...blocos, ...reunioesSemana];
  const inicioMin = todos.length ? Math.min(...todos.map((b) => Math.floor(minutos(b.inicio) / 60) * 60)) : 8 * 60;
  const fimMin = todos.length ? Math.max(...todos.map((b) => Math.ceil(minutos(b.fim) / 60) * 60)) : 18 * 60;
  const pxMin = telemovel ? 1.5 : 1.15;
  const altura = (fimMin - inicioMin) * pxMin;
  const horas = Array.from({ length: (fimMin - inicioMin) / 60 + 1 }, (_, i) => inicioMin + i * 60);

  // Disciplina de cada bloco e o módulo dado em cada dia.
  const ligacao = useMemo(() => new Map(blocos.map((b) => [b.id, estado.disciplinas.find((d) => d.id === b.disciplinaId)])), [blocos, estado.disciplinas]);
  const moduloNoDia = (dId: string, data: ISODate) => {
    const p = planos.find((x) => x.disciplina.id === dId);
    const pm = p?.modulos.find((m) => m.sessoes.some((s) => s.data === data));
    return pm?.modulo;
  };

  /** Tempos desta disciplina neste dia, por ordem (para saber quais se perderam). */
  const blocosDoDia = (dId: string, dia: number) => blocos.filter((x) => x.disciplinaId === dId && x.dia === dia);

  /** Porque não há aula neste bloco nesta data: o dia todo, ou só alguns tempos da disciplina. */
  const semAula = (b: Bloco, data: ISODate) => semAulaNoBloco(estado, blocos, b, data);

  const gravarSemAula = () => {
    if (!detalhe || !marcar) return;
    const { bloco: b, data } = detalhe;
    const d = ligacao.get(b.id);
    if (!d) return;
    const n = blocosDoDia(d.id, b.dia).length;
    const nova: Ausencia = marcar.todos || n === 1
      ? { id: uid(), nome: nomeDoMotivo(marcar.motivo, marcar.outro), inicio: data, fim: data, disciplinaId: d.id, conta: marcar.conta || undefined }
      : { id: uid(), nome: nomeDoMotivo(marcar.motivo, marcar.outro), inicio: data, fim: data, disciplinaId: d.id, tempos: 1, hora: b.inicio, conta: marcar.conta || undefined };
    atualizar((e) => ({ ...e, ausencias: [...(e.ausencias ?? []), nova] }));
    fecharDetalhe();
  };

  const agora = new Date();
  const minAgora = agora.getHours() * 60 + agora.getMinutes();

  const setas = (
    <div className="zoom" role="group" aria-label="Semana">
      <button className="icon-btn" onClick={() => setSegunda((s) => addDays(s, -7))} aria-label="Semana anterior">‹</button>
      <button className="icon-btn semana-hoje" onClick={() => setSegunda(segundaDe(hoje))} disabled={segunda === segundaDe(hoje)}>Hoje</button>
      <button className="icon-btn" onClick={() => setSegunda((s) => addDays(s, 7))} aria-label="Semana seguinte">›</button>
    </div>
  );
  // No telemóvel, as datas e as setas numa só linha, no lugar do título.
  const navegacao = (
    <div className="semana-nav">
      <strong>{intervaloCurto(segunda, dias)}</strong>
      <div className="row">
        {setas}
        <button className="icon-btn btn-pdf" onClick={onExportar} aria-label="Exportar PDF">PDF</button>
      </div>
    </div>
  );

  return (
    <div className={'page semana-page' + (telemovel && blocos.length ? ' com-nav' : '')}>
      {telemovel && blocos.length > 0 && navegacao}
      <div className="page-head">
        <div>
          <h1>Horário</h1>
          <p className="muted">{blocos.length ? `${intervaloSemana(segunda, dias)}` : 'Grelha semanal da escola: ficheiro .ics (ex.: inforarios.pt), PDF (ex.: Untis) ou à mão.'}</p>
        </div>
        <div className="row wrap">
          {!telemovel && blocos.length > 0 && setas}
          {!telemovel && blocos.length > 0 && <button className="btn" onClick={onExportar}>Exportar PDF</button>}
        </div>
      </div>

      {!blocos.length && (
        <div className="empty">
          <p>Sem horário.</p>
          <p className="small muted">As aulas (dia, hora e tempos) entram em Disciplinas.</p>
          {!telemovel && <div className="row"><button className="btn primary" onClick={onIrDisciplinas}>Ir para Disciplinas</button></div>}
        </div>
      )}

      <ZonaZoom ativa={telemovel}>
      {blocos.length > 0 && (
        <div className={'semana' + (entrada ? ` entra-${entrada}` : '')} ref={grelha} key={segunda} onAnimationEnd={() => setEntrada('')} style={{ ['--dias' as string]: dias }}>
          <div className="semana-cab">
            <span />
            {datas.map((d) => (
              <span key={d} className={'semana-dia' + (d === hoje ? ' hoje' : '')}>
                <small>{DIAS_SEMANA[weekday(d)]}</small>
                <strong>{Number(d.slice(8, 10))}</strong>
                {pausaNoDia(estado.calendario, d) && <em className="semana-dia-pausa">{pausaNoDia(estado.calendario, d)}</em>}
              </span>
            ))}
          </div>
          <div className="semana-corpo" style={{ height: altura }}>
            <div className="semana-horas">
              {horas.map((m) => (
                <span key={m} style={{ top: (m - inicioMin) * pxMin }}>{String(m / 60).padStart(2, '0')}:00</span>
              ))}
            </div>
            {datas.map((data, i) => {
              const passado = data < hoje;
              // Interrupção letiva ou feriado: sem aulas nem atividades da semana (as reuniões marcadas ficam).
              const pausa = pausaNoDia(estado.calendario, data);
              return (
                <div key={data} className={'semana-col' + (data === hoje ? ' hoje' : '') + (pausa ? ' em-pausa' : '')} onClick={(ev) => novaMarcacao(data, ev)}>
                  {horas.map((m) => <div key={m} className="semana-linha" style={{ top: (m - inicioMin) * pxMin }} />)}
                  {blocos.filter((b) => b.dia === i && !pausa).map((b) => {
                    const d = ligacao.get(b.id);
                    const sa = semAula(b, data);
                    // Conta como aula (sumário numerado): não se risca, só se assinala.
                    const motivo = sa && !sa.conta ? sa.motivo : undefined;
                    const nota = sa?.conta ? sa.motivo : undefined;
                    const mod = d && !motivo ? moduloNoDia(d.id, data) : undefined;
                    // Disciplina anual (ensino geral): o módulo é a própria disciplina, não vale a pena repetir.
                    const mostrarMod = mod && !mod.anual;
                    const top = (minutos(b.inicio) - inicioMin) * pxMin;
                    const h = (minutos(b.fim) - minutos(b.inicio)) * pxMin - 3;
                    const { faixa, n } = lado.get(b.id) ?? { faixa: 0, n: 1 };
                    const nome = ehAula(b) ? sigla(b.titulo) : b.titulo;
                    const linha2 = [nomeTurmas(b.turmas), b.sala].filter(Boolean).join(' · ');
                    const titulo = `${b.inicio}–${b.fim} ${b.titulo}${linha2 ? `\n${linha2}` : ''}${mod ? `\n${mod.codigo ?? ''} ${mod.nome}` : ''}${motivo ? `\n${motivo}` : ''}${nota ? `\n${nota} (conta como aula)` : ''}`;
                    return (
                      <button
                        type="button"
                        key={b.id}
                        className={'semana-bloco' + (ehAula(b) ? '' : ' outro') + (passado ? ' passado' : '') + (motivo ? ' sem-aula' : '') + (nota ? ' conta' : '')}
                        style={{ top, height: h, left: `calc(${(faixa / n) * 100}% + 2px)`, right: `calc(${((n - faixa - 1) / n) * 100}% + 2px)`, ['--cor' as string]: d?.cor ?? 'var(--border)' }}
                        title={titulo}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setDetalhe({ bloco: b, data });
                        }}
                      >
                        <span className="sb-nome">{nome}</span>
                        {/* Turma e sala em linhas próprias: numa coluna estreita (telemóvel) cabem sem cortar. */}
                        {b.turmas.length > 0 && <span className="sb-sub">{nomeTurmas(b.turmas)}</span>}
                        {b.sala && <span className="sb-sub">{b.sala}</span>}
                        {motivo ? <span className="sb-mod">{motivo}</span> : nota ? <span className="sb-mod">{nota} · conta</span> : mostrarMod && <span className="sb-mod">{mod.codigo?.replace(/^UC0*/, '') ?? mod.nome}</span>}
                      </button>
                    );
                  })}
                  {reunioesSemana.filter((r) => r.dia === i).map((r) => {
                    const { faixa, n } = lado.get(r.id) ?? { faixa: 0, n: 1 };
                    return (
                      <div key={r.id} className={'semana-bloco reuniao-bloco' + (r.servico ? ' servico' : '') + (passado ? ' passado' : '')} role="button"
                        onClick={(ev) => { ev.stopPropagation(); const orig = (estado.reunioes ?? []).find((x) => `r:${x.id}` === r.id); if (orig) setMarcacao(orig); }}
                        style={{ top: (minutos(r.inicio) - inicioMin) * pxMin, height: (minutos(r.fim) - minutos(r.inicio)) * pxMin - 3, left: `calc(${(faixa / n) * 100}% + 2px)`, right: `calc(${((n - faixa - 1) / n) * 100}% + 2px)`, ['--rcor' as string]: r.servico ? undefined : disciplinaDaTurma(estado.disciplinas, r.turmas[0])?.cor }}
                        title={`${r.inicio}–${r.fim} ${r.titulo}${r.turmas[0] ? ` · ${r.turmas[0]}` : ''}${r.sala ? ` · ${r.sala}` : ''}`}>
                        <span className="sb-nome">{r.servico ? r.titulo : 'Reunião'}</span>
                        {r.turmas[0] && <span className="sb-sub">{r.turmas[0]}</span>}
                        {r.sala && <span className="sb-sub">{r.sala}</span>}
                      </div>
                    );
                  })}
                  {data === hoje && minAgora >= inicioMin && minAgora <= fimMin && <div className="semana-agora" style={{ top: (minAgora - inicioMin) * pxMin }} />}
                </div>
              );
            })}
          </div>
        </div>
      )}

      </ZonaZoom>
      {blocos.length > 0 && <p className="small muted semana-dica">Tocar num espaço livre: marcar um serviço ou uma reunião.</p>}

      {marcacao && (
        <ReuniaoForm inicial={marcacao} turmas={turmasApp} onGravar={gravarMarcacao} onFechar={() => setMarcacao(null)}
          onApagar={(estado.reunioes ?? []).some((x) => x.id === marcacao.id) ? () => { atualizar((e) => ({ ...e, reunioes: (e.reunioes ?? []).filter((x) => x.id !== marcacao.id) })); setMarcacao(null); } : undefined} />
      )}

      {detalhe && (() => {
        const { bloco: b, data } = detalhe;
        const d = ligacao.get(b.id);
        const sa = semAula(b, data);
        const motivo = sa && !sa.conta ? sa.motivo : undefined;
        const mod = d && !motivo ? moduloNoDia(d.id, data) : undefined;
        const nDia = d ? blocosDoDia(d.id, b.dia).length : 0;
        const h = (x: string) => x.replace(':', 'h');
        return (
          <div className="sheet-backdrop center" onClick={fecharDetalhe}>
            <div className="dialog aula-detalhe" role="dialog" aria-modal="true" aria-label={b.titulo} onClick={(e) => e.stopPropagation()} style={{ ['--cor' as string]: d?.cor ?? 'var(--border)' }}>
              <p className="aula-quando">{DIAS_EXTENSO[b.dia]}, {data.slice(8, 10)}/{data.slice(5, 7)} · {h(b.inicio)}–{h(b.fim)}</p>
              <h2>{b.titulo}</h2>
              {ehAula(b) && sigla(b.titulo) !== b.titulo && <p className="muted aula-sigla">{sigla(b.titulo)}</p>}
              {(b.turmas.length > 0 || b.sala) && (
                <dl className="aula-dados">
                  {b.turmas.length > 0 && <div><dt>Turma</dt><dd>{nomeTurmas(b.turmas)}</dd></div>}
                  {b.sala && <div><dt>Sala</dt><dd>{b.sala}</dd></div>}
                </dl>
              )}
              {sa?.conta && (
                <p className="muted">{sa.motivo} · conta como aula (sumário numerado)
                  {' '}<button className="link-btn small" onClick={() => { atualizar((e) => ({ ...e, ausencias: (e.ausencias ?? []).filter((x) => x.id !== sa.ausencia!.id) })); fecharDetalhe(); }}>Anular</button>
                </p>
              )}
              {motivo && (
                <p className="warn">Sem aula: {motivo}
                  {sa?.ausencia && <> <button className="link-btn small" onClick={() => { atualizar((e) => ({ ...e, ausencias: (e.ausencias ?? []).filter((x) => x.id !== sa.ausencia!.id) })); fecharDetalhe(); }}>Anular</button></>}
                </p>
              )}
              {marcar && d && (
                <div className="nao-houve">
                  <div className="row wrap">
                    <EscolherMotivo motivo={marcar.motivo} outro={marcar.outro} onMotivo={(m) => setMarcar({ ...marcar, motivo: m })} onOutro={(t) => setMarcar({ ...marcar, outro: t })} />
                  </div>
                  <label className="check-linha">
                    <input type="checkbox" checked={marcar.conta} onChange={(e) => setMarcar({ ...marcar, conta: e.target.checked })} />
                    Conta como aula (sumário numerado)
                  </label>
                  {nDia > 1 && (
                    <div className="seg" role="radiogroup" aria-label="Tempos">
                      <button type="button" role="radio" aria-checked={!marcar.todos} className={!marcar.todos ? 'on' : ''} onClick={() => setMarcar({ ...marcar, todos: false })}>Só este tempo</button>
                      <button type="button" role="radio" aria-checked={marcar.todos} className={marcar.todos ? 'on' : ''} onClick={() => setMarcar({ ...marcar, todos: true })}>Os {nDia} tempos do dia</button>
                    </div>
                  )}
                </div>
              )}
              {mod && !mod.anual && (
                <p className="aula-modulo"><small className="muted">Neste dia</small><br />{mod.codigo ? `${mod.codigo} · ` : ''}{mod.nome}</p>
              )}
              {marcar ? (
                <div className="row wrap end">
                  <button className="btn" onClick={() => setMarcar(null)}>Cancelar</button>
                  <button className="btn primary" onClick={gravarSemAula}>Gravar</button>
                </div>
              ) : (
                <div className="row wrap end">
                  {d && !sa && <button className="btn" onClick={() => setMarcar({ motivo: MOTIVOS_AUSENCIA[0], outro: '', todos: false, conta: false })}>Não houve aula</button>}
                  {d && mod && <button className="btn" onClick={() => { fecharDetalhe(); onAbrir(d.id, mod.id); }}>{mod.anual ? 'Ver disciplina' : 'Ver módulo'}</button>}
                  <button className="btn primary" onClick={fecharDetalhe}>Fechar</button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

    </div>
  );
}
