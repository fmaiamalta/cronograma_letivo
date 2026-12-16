import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarioView } from './components/CalendarioView';
import { CatalogoView } from './components/CatalogoView';
import { Gantt } from './components/Gantt';
import { CronogramaTelemovel } from './components/CronogramaTelemovel';
import { HorarioView } from './components/HorarioView';
import { IconBook, IconCalendar, IconClock, IconList, IconReuniao, IconSemAula, IconTimeline, IconTurma } from './components/icons';
import { ReunioesView } from './components/ReunioesView';
import { Ausencias } from './components/Ausencias';
import { ExportarDialog } from './components/ExportarDialog';
import { HorarioSemana } from './components/HorarioSemana';
import { ModuloPanel } from './components/ModuloPanel';
import { ContaDialog } from './components/ContaDialog';
import { SyncDialog } from './components/SyncDialog';
import { TarefaForm, type DestinoTarefa } from './components/TarefaForm';
import { EnviarDialog, ReceberDialog } from './components/TransferDialog';
import { TarefasView } from './components/TarefasView';
import { TurmaView } from './components/TurmaView';
import { todayISO } from './lib/dates';
import { planear } from './lib/engine';
import { aulasDe, temposDasAulas } from './lib/horario';
import { exemplo } from './lib/presets';
import { calendarioDoLink, useEstado, validarEstado } from './lib/store';
import { gistDoTexto, gravarSync, lerSync, obter, publicar, type ConfigSync } from './lib/sync';
import { nuvemConfigurada } from './lib/nuvem';
import { aplicarPacote, codificar, descodificar } from './lib/transfer';
import { useNuvem } from './lib/useNuvem';
import { copiaDiaria, guardarCopia } from './lib/copias';
import { CopiasDialog } from './components/CopiasDialog';
import { aplicarMinutosProfissional, ehGeral, ensinoDe, minutosDe, type CalendarioEscolar, type Modulo } from './lib/types';

// 'semana' é a grelha do horário; 'horario' ficou com as disciplinas (o nome antigo do separador).
type Separador = 'cronograma' | 'semana' | 'reunioes' | 'horario' | 'semaulas' | 'calendario' | 'catalogo' | 'turma';

const SEPARADORES: { id: Separador; nome: string; Icone: () => JSX.Element }[] = [
  { id: 'cronograma', nome: 'Cronograma', Icone: IconTimeline },
  { id: 'semana', nome: 'Horário', Icone: IconClock },
  { id: 'reunioes', nome: 'Agenda', Icone: IconReuniao },
  { id: 'semaulas', nome: 'Sem aulas', Icone: IconSemAula },
  { id: 'turma', nome: 'Turma', Icone: IconTurma },
  { id: 'horario', nome: 'Disciplinas', Icone: IconList },
  { id: 'calendario', nome: 'Calendário', Icone: IconCalendar },
  { id: 'catalogo', nome: 'Catálogo', Icone: IconBook },
];

function lerPreferencia<T>(chave: string, padrao: T): T {
  try {
    const v = localStorage.getItem(chave);
    return v ? (JSON.parse(v) as T) : padrao;
  } catch {
    return padrao;
  }
}

function gravarPreferencia(chave: string, v: unknown) {
  try {
    localStorage.setItem(chave, JSON.stringify(v));
  } catch {
    // Sem armazenamento: a preferência dura só esta sessão.
  }
}

// Telemóvel (ao alto ou deitado): só consulta. Tablets e computadores editam.
const CONSULTA = '(max-width: 760px), (pointer: coarse) and (max-height: 500px)';

function useTelemovel(): boolean {
  const [v, setV] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(CONSULTA).matches);
  useEffect(() => {
    const m = matchMedia(CONSULTA);
    const f = () => setV(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return v;
}

export default function App() {
  const telemovel = useTelemovel();
  const [transfer, setTransfer] = useState<'enviar' | 'receber' | 'sync' | 'conta' | null>(() => (location.hash.includes('dados=') ? 'receber' : null));
  const [dadosLink] = useState(() => (location.hash.includes('dados=') ? location.hash : ''));
  const { estado, atualizar, setEstado, gravado } = useEstado();
  const [pdf, setExportar] = useState<'cronograma' | 'horario' | null>(null);
  const [sep, setSep] = useState<Separador>(() =>
    estado.disciplinas.length || (typeof matchMedia !== 'undefined' && matchMedia(CONSULTA).matches) ? 'cronograma' : 'semana',
  );
  const [pxDia, setPxDia] = useState<number>(() => lerPreferencia('cronograma.zoom', 3));
  // Telemóvel: 1 = ano inteiro no ecrã.
  // Telemóvel: linha do tempo (o ano inteiro) ou lista de cartões por UC.
  const [vistaTel, setVistaTel] = useState<'linha' | 'lista'>(() => (lerPreferencia<number>('cronograma.vistaTel', 0) === 1 ? 'lista' : 'linha'));
  const [filtroTurma, setFiltroTurma] = useState<string>('');
  // Agenda: reuniões ou tarefas.
  const [vistaAgenda, setVistaAgenda] = useState<'reunioes' | 'tarefas'>('reunioes');
  const [aberto, setAberto] = useState<{ d: string; m: string } | null>(null);
  const [editar, setEditar] = useState<string | null>(null);
  const [formTarefa, setFormTarefa] = useState<{ inicial?: DestinoTarefa } | null>(null);
  const [calRecebido, setCalRecebido] = useState<CalendarioEscolar | null>(() => calendarioDoLink(location.hash));
  const [hoje, setHoje] = useState(todayISO());

  // A linha do dia atual avança sozinha se a app ficar aberta de um dia para o outro.
  useEffect(() => {
    const t = setInterval(() => setHoje(todayISO()), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => gravarPreferencia('cronograma.zoom', pxDia), [pxDia]);
  // No telemóvel e no tablet, a página nunca aumenta com os dedos: cabeçalho,
  // títulos e separadores ficam iguais; só os quadros se aproximam.
  const toque = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  useEffect(() => {
    if (!telemovel && !toque) return;
    const meta = document.querySelector('meta[name="viewport"]');
    const antes = meta?.getAttribute('content') ?? '';
    meta?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover');
    const impedir = (e: Event) => e.preventDefault();
    document.addEventListener('gesturestart', impedir, { passive: false });
    document.addEventListener('gesturechange', impedir, { passive: false });
    return () => {
      meta?.setAttribute('content', antes);
      document.removeEventListener('gesturestart', impedir);
      document.removeEventListener('gesturechange', impedir);
    };
  }, [telemovel, toque]);
  useEffect(() => gravarPreferencia('cronograma.vistaTel', vistaTel === 'lista' ? 1 : 0), [vistaTel]);

  // Disciplinas com aulas (dia e hora): os tempos por dia saem daí.
  const temposH = useMemo(() => {
    const m = new Map<string, number[]>();
    for (const d of estado.disciplinas) {
      const t = temposDasAulas(aulasDe(d, estado));
      if (t) m.set(d.id, t);
    }
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado.horario, estado.disciplinas, estado.calendario.minutosPorTempo]);
  const planos = useMemo(
    () => estado.disciplinas.map((d) => planear(temposH.has(d.id) ? { ...d, tempos: temposH.get(d.id)! } : d, estado.calendario, estado.periodosTurma, hoje, estado.ausencias)),
    [estado.disciplinas, estado.calendario, estado.periodosTurma, hoje, estado.ausencias, temposH],
  );
  const turmas = [...new Set(estado.disciplinas.map((d) => d.turma))].sort();
  // Agrupados por tipo de ensino (profissional, secundário, básico), mantendo a ordem do horário.
  const ORDEM_ENSINO = { profissional: 0, secundario: 1, basico: 2 } as const;
  const ordenados = planos
    .map((p, i) => ({ p, i }))
    .sort((a, b) => ORDEM_ENSINO[ensinoDe(a.p.disciplina)] - ORDEM_ENSINO[ensinoDe(b.p.disciplina)] || a.i - b.i)
    .map((x) => x.p);
  const visiveis = filtroTurma ? ordenados.filter((p) => p.disciplina.turma === filtroTurma) : ordenados;

  // Minutos por tempo do profissional: um valor para todas (ou "vários", se diferem).
  const profissionais = estado.disciplinas.filter((d) => !ehGeral(d));
  const valoresMin = new Set(profissionais.map((d) => minutosDe(d, estado.calendario)));
  const minutosComuns = valoresMin.size === 1 ? [...valoresMin][0] : undefined;

  // O mesmo campo no computador (topo do cronograma) e no telemóvel (linha por baixo dos filtros).
  const campoMinutos = profissionais.length > 0 && (
    <label className="minutos-prof" title="Muda em todas as disciplinas do profissional; em cada disciplina pode escolher-se outro valor">
      Profissional: 1 tempo conta
      <select value={minutosComuns ?? ''} onChange={(e) => atualizar((x) => aplicarMinutosProfissional(x, Number(e.target.value)))}>
        {minutosComuns === undefined && <option value="">vários</option>}
        {[...new Set([45, 50, 60, 90, estado.calendario.minutosPorTempo])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} min</option>)}
      </select>
    </label>
  );

  const mudarModulo = (dId: string, mId: string, f: (m: Modulo) => Modulo) =>
    atualizar((e) => ({
      ...e,
      disciplinas: e.disciplinas.map((d) => (d.id === dId ? { ...d, modulos: d.modulos.map((m) => (m.id === mId ? f(m) : m)) } : d)),
    }));

  const alternarTarefa = (dId: string, mId: string, tId: string) =>
    mudarModulo(dId, mId, (m) => ({ ...m, tarefas: m.tarefas.map((t) => (t.id === tId ? { ...t, feita: !t.feita } : t)) }));

  /** Grava uma tarefa nova ou editada; se mudou de módulo, sai do antigo. */
  const gravarTarefa = (antes: DestinoTarefa | undefined, depois: DestinoTarefa) => {
    atualizar((e) => ({
      ...e,
      disciplinas: e.disciplinas.map((d) => ({
        ...d,
        modulos: d.modulos.map((m) => {
          let tarefas = m.tarefas;
          if (antes && d.id === antes.dId && m.id === antes.mId) tarefas = tarefas.filter((t) => t.id !== antes.tarefa.id);
          if (d.id === depois.dId && m.id === depois.mId) {
            // No mesmo módulo fica no mesmo lugar; num módulo novo entra no fim.
            tarefas = m.tarefas.some((t) => t.id === depois.tarefa.id)
              ? m.tarefas.map((t) => (t.id === depois.tarefa.id ? depois.tarefa : t))
              : [...tarefas, depois.tarefa];
          }
          return tarefas === m.tarefas ? m : { ...m, tarefas };
        }),
      })),
    }));
    setFormTarefa(null);
  };

  const apagarTarefa = (alvo: DestinoTarefa) => {
    mudarModulo(alvo.dId, alvo.mId, (m) => ({ ...m, tarefas: m.tarefas.filter((t) => t.id !== alvo.tarefa.id) }));
    setFormTarefa(null);
  };

  const carregarExemplo = () => {
    guardarCopia(estado, 'Antes do exemplo');
    atualizar((e) => ({ ...e, ...exemplo() }));
    setSep('cronograma');
  };

  const exportar = () => {
    const blob = new Blob([JSON.stringify(estado, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cronograma-${estado.calendario.anoLetivo.replace('/', '-')}-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const importarCopia = async (file: File) => {
    try {
      const e = validarEstado(JSON.parse(await file.text()));
      if (!e) throw new Error('formato desconhecido');
      if (confirm('Substituir todos os dados pelos do ficheiro?')) { guardarCopia(estado, 'Antes de importar um ficheiro'); setEstado(e); }
    } catch (err) {
      alert(`Ficheiro inválido: ${(err as Error).message}`);
    }
  };

  const aceitarCalendario = () => {
    if (calRecebido) atualizar((e) => ({ ...e, calendario: calRecebido }));
    fecharBanner();
  };
  const fecharBanner = () => {
    setCalRecebido(null);
    history.replaceState(null, '', location.pathname + location.search);
  };

  // ---- Conta (e-mail): os mesmos dados em todos os aparelhos ----
  const conta = useNuvem(estado, setEstado);
  // Títulos fixos da disciplina aberta: no computador ficam logo abaixo do título da página
  // (só o <main> desliza); no telemóvel, abaixo da barra de cima.
  useEffect(() => {
    const barra = document.querySelector<HTMLElement>(telemovel ? '.topbar' : 'main .page-head');
    if (!barra) return;
    const medir = () => document.documentElement.style.setProperty('--altura-topo', `${barra.offsetHeight}px`);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(barra);
    return () => ro.disconnect();
  }, [telemovel, sep]);
  // Menu "⋯": fecha ao clicar fora dele ou com Esc.
  useEffect(() => {
    const fora = (e: Event) => {
      const menu = document.querySelector<HTMLDetailsElement>('details.menu[open]');
      if (menu && !(e.target instanceof Node && menu.contains(e.target))) menu.removeAttribute('open');
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') document.querySelector('details.menu[open]')?.removeAttribute('open'); };
    document.addEventListener('pointerdown', fora);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', esc); };
  }, []);
  const [copias, setCopias] = useState(false);
  // Uma cópia por dia, com o que o aparelho tem ao abrir (antes de receber da conta).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => copiaDiaria(estado), []);

  // ---- Sincronização automática antiga por Gist (computador → telemóvel) ----
  // Fica parada quando há conta, para haver uma só fonte de dados.
  const [sync, setSyncState] = useState<ConfigSync>(() => {
    // Link "#sync=..." aberto diretamente (Android): fica ligado a esse Gist.
    const g = gistDoTexto(location.hash);
    return g ? gravarSync({ ...lerSync(), gistId: g, token: undefined, etag: undefined }) : lerSync();
  });
  const setSync = useCallback((f: (s: ConfigSync) => ConfigSync) => setSyncState((s) => gravarSync(f(s))), []);
  const estadoRef = useRef(estado);
  estadoRef.current = estado;
  const syncRef = useRef(sync);
  syncRef.current = sync;
  const ultimoEnviado = useRef('');

  useEffect(() => {
    if (gistDoTexto(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  }, []);

  const enviarAgora = useCallback(
    async (token?: string) => {
      const s = syncRef.current;
      const tk = token ?? s.token;
      if (!tk) return;
      const codigo = await codificar(estadoRef.current);
      try {
        const id = await publicar(tk, s.gistId, codigo);
        ultimoEnviado.current = codigo;
        setSync((x) => ({ ...x, token: tk, gistId: id, ultimo: new Date().toISOString(), erro: undefined }));
      } catch (err) {
        setSync((x) => ({ ...x, erro: (err as Error).message }));
        throw err;
      }
    },
    [setSync],
  );

  // Computador: envia 3 s depois da última alteração.
  useEffect(() => {
    if (!sync.token || !sync.gistId || conta.email) return;
    const t = setTimeout(async () => {
      if ((await codificar(estadoRef.current)) === ultimoEnviado.current) return;
      enviarAgora().catch(() => undefined);
    }, 3000);
    return () => clearTimeout(t);
  }, [estado, sync.token, sync.gistId, conta.email, enviarAgora]);

  // Telemóvel: vai buscar ao abrir, ao voltar à app e de 5 em 5 minutos.
  const puxar = useCallback(async () => {
    const s = syncRef.current;
    if (s.token || !s.gistId) return;
    try {
      const r = await obter(s.gistId, s.etag);
      if (r.naoMudou || !r.codigo) {
        setSync((x) => ({ ...x, ultimo: new Date().toISOString(), erro: undefined }));
        return;
      }
      const p = await descodificar(r.codigo);
      if (!p) throw new Error('Dados recebidos inválidos.');
      atualizar((e) => aplicarPacote(e, p));
      setSync((x) => ({ ...x, etag: r.etag, ultimo: new Date().toISOString(), erro: undefined }));
    } catch (err) {
      setSync((x) => ({ ...x, erro: (err as Error).message }));
    }
  }, [atualizar, setSync]);

  useEffect(() => {
    if (sync.token || !sync.gistId || conta.email) return;
    puxar();
    const aoVoltar = () => document.visibilityState === 'visible' && puxar();
    document.addEventListener('visibilitychange', aoVoltar);
    const t = setInterval(puxar, 5 * 60_000);
    return () => {
      document.removeEventListener('visibilitychange', aoVoltar);
      clearInterval(t);
    };
  }, [sync.token, sync.gistId, conta.email, puxar]);

  // A sincronização por Gist só aparece a quem já a tinha ligado.
  const gistLigado = !!(sync.token || sync.gistId);

  const separadores = telemovel ? SEPARADORES.filter((x) => x.id === 'cronograma' || x.id === 'semana' || x.id === 'reunioes' || x.id === 'semaulas' || x.id === 'turma') : SEPARADORES;
  // No telemóvel não há Calendário nem Catálogo: mostra o cronograma.
  const atual: Separador = !telemovel ? sep : sep === 'horario' ? 'semana' : sep === 'calendario' || sep === 'catalogo' ? 'cronograma' : sep;

  const fecharTransfer = () => {
    setTransfer(null);
    if (location.hash.includes('dados=')) history.replaceState(null, '', location.pathname + location.search);
  };

  const fecharMenu = (e: React.MouseEvent) => (e.currentTarget.closest('details') as HTMLDetailsElement | null)?.removeAttribute('open');

  const nTarefas = estado.disciplinas.reduce((n, d) => n + d.modulos.reduce((k, m) => k + m.tarefas.filter((t) => !t.feita).length, 0), 0);
  const seletorAgenda = (
    <div className="seg agenda-vista" role="radiogroup" aria-label="Agenda">
      <button type="button" role="radio" aria-checked={vistaAgenda === 'reunioes'} className={vistaAgenda === 'reunioes' ? 'on' : ''} onClick={() => setVistaAgenda('reunioes')}>Reuniões</button>
      <button type="button" role="radio" aria-checked={vistaAgenda === 'tarefas'} className={vistaAgenda === 'tarefas' ? 'on' : ''} onClick={() => setVistaAgenda('tarefas')}>Tarefas{nTarefas > 0 && <span className="contador">{nTarefas}</span>}</button>
    </div>
  );

  const planoAberto = aberto && planos.find((p) => p.disciplina.id === aberto.d);
  const pmAberto = planoAberto && planoAberto.modulos.find((m) => m.modulo.id === aberto!.m);

  return (
    <div className={'app' + (telemovel ? ' telemovel' : '')}>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden />
          <div>
            <strong>Cronograma Letivo</strong>
            <small>{[estado.docente, estado.calendario.escola || 'Cursos profissionais', estado.calendario.anoLetivo].filter(Boolean).join(' · ')}</small>
          </div>
        </div>
        <nav className="tabs" aria-label="Secções">
          {separadores.map(({ id, nome, Icone }) => (
            <button key={id} className={atual === id ? 'active' : ''} onClick={() => setSep(id)} aria-current={atual === id ? 'page' : undefined}>
              <Icone /> <span>{nome}</span>
            </button>
          ))}
        </nav>
        <details className="menu">
          <summary aria-label="Mais opções">⋯</summary>
          <div className="menu-pop" onClick={fecharMenu}>
            {nuvemConfigurada && (
              <button onClick={() => setTransfer('conta')}>{conta.email ? `Conta: ${conta.email}` : 'Entrar com o e-mail'}</button>
            )}
            {telemovel ? (
              <>
                <button onClick={() => setTransfer('receber')}>Receber do computador</button>
                {sync.gistId && !sync.token && <button onClick={() => puxar()}>Atualizar agora</button>}
              </>
            ) : (
              <>
                {(!nuvemConfigurada || gistLigado) && <button onClick={() => setTransfer('sync')}>Sincronizar com o telemóvel</button>}
                <button onClick={() => setTransfer('enviar')}>Enviar link (manual)</button>
              </>
            )}
            <button onClick={() => setCopias(true)}>Cópias e versões anteriores</button>
            <button onClick={exportar}>Exportar cópia (.json)</button>
            <label>
              Importar cópia
              <input type="file" hidden accept=".json,application/json" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importarCopia(f); }} />
            </label>
            {!telemovel && <button onClick={() => { setSep('cronograma'); setTimeout(() => window.print(), 100); }}>Imprimir ou guardar PDF</button>}
            <p className="creditos">Desenvolvido por Spiga</p>
          </div>
        </details>
      </header>

      {telemovel && sync.erro && !sync.token && <div className="banner warn-bg">Sincronização: {sync.erro}</div>}
      {!gravado && <div className="banner warn-bg">Os dados não estão a ser guardados neste browser (janela privada?). Convém exportar uma cópia.</div>}

      {calRecebido && (
        <div className="banner">
          <span>Calendário escolar {calRecebido.anoLetivo}{calRecebido.escola ? ` (${calRecebido.escola})` : ''} recebido por link.</span>
          <div className="row">
            <button className="btn primary" onClick={aceitarCalendario}>Usar este calendário</button>
            <button className="btn" onClick={fecharBanner}>Ignorar</button>
          </div>
        </div>
      )}

      <main>
        {atual === 'cronograma' && (
          <div className={'page wide' + (telemovel ? ' gc-page' : '')}>
            {telemovel && planos.length > 0 && (
              <div className="gc-controls">
                <select value={filtroTurma} onChange={(e) => setFiltroTurma(e.target.value)} aria-label="Filtrar por turma">
                  <option value="">Todas as turmas</option>
                  {turmas.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
                <div className="seg ct-vista" role="radiogroup" aria-label="Vista">
                  <button type="button" role="radio" aria-checked={vistaTel === 'linha'} className={vistaTel === 'linha' ? 'on' : ''} onClick={() => setVistaTel('linha')}>Linha</button>
                  <button type="button" role="radio" aria-checked={vistaTel === 'lista'} className={vistaTel === 'lista' ? 'on' : ''} onClick={() => setVistaTel('lista')}>Lista</button>
                </div>
                <button className="icon-btn btn-pdf" onClick={() => setExportar('cronograma')} aria-label="Exportar PDF">PDF</button>
              </div>
            )}
            <div className="page-head">
              <div>
                <h1>Cronograma {estado.calendario.anoLetivo}</h1>
                <p className="muted print-hide ajuda">Interrupções a cinzento. Linha vermelha: hoje.</p>
              </div>
              {planos.length > 0 && (
                <div className="row wrap print-hide">
                  {campoMinutos}
                  <select value={filtroTurma} onChange={(e) => setFiltroTurma(e.target.value)} aria-label="Filtrar por turma">
                    <option value="">Todas as turmas</option>
                    {turmas.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <div className="zoom" role="group" aria-label="Zoom">
                    <button className="icon-btn" onClick={() => setPxDia((z) => Math.max(1.5, z - 1))} aria-label="Afastar">−</button>
                    <button className="icon-btn" onClick={() => setPxDia((z) => Math.min(40, z + 1))} aria-label="Aproximar">+</button>
                  </div>
                  <button className="btn" onClick={() => setExportar('cronograma')}>Exportar PDF</button>
                </div>
              )}
            </div>
            {!estado.calendario.importadoDe && planos.length > 0 && (
              <div className="banner print-hide ajuda" style={{ margin: '0 0 12px' }}>
                <span>Calendário nacional em uso. Falta importar o calendário da escola.</span>
                <button className="btn" onClick={() => setSep('calendario')}>Importar calendário</button>
              </div>
            )}
            {planos.length === 0 ? (
              telemovel ? (
                <div className="empty">
                  <p>Sem dados.</p>
                  <div className="row">
                    {nuvemConfigurada ? (
                      <button className="btn primary" onClick={() => setTransfer('conta')}>Entrar com o e-mail</button>
                    ) : (
                      <button className="btn primary" onClick={() => setTransfer('receber')}>Receber do computador</button>
                    )}
                  </div>
                </div>
              ) : <div className="empty">
                <p>Sem disciplinas no horário.</p>
                <div className="row">
                  <button className="btn primary" onClick={() => setSep('semana')}>Importar o horário</button>
                  <button className="btn" onClick={carregarExemplo}>Ver um exemplo</button>
                </div>
              </div>
            ) : (
              telemovel ? (
                <CronogramaTelemovel estado={estado} planos={visiveis} hoje={hoje} vista={vistaTel} onAbrir={(d, m) => setAberto({ d, m })} />
              ) : <Gantt
                calendario={estado.calendario}
                planos={visiveis}
                periodosTurma={estado.periodosTurma}
                  ausencias={estado.ausencias ?? []}
                hoje={hoje}
                pxDia={pxDia}
                onZoom={setPxDia}
                onAbrir={(d, m) => setAberto({ d, m })}
              />
            )}
            <p className="legend ajuda">
              {estado.calendario.interrupcoes.map((i) => `${i.nome} ${i.inicio.slice(8, 10)}/${i.inicio.slice(5, 7)}–${i.fim.slice(8, 10)}/${i.fim.slice(5, 7)}`).join(' | ')}
              . Linhas finas: feriados.{(estado.ausencias ?? []).some((a) => !a.disciplinaId && !a.conta) && ' Riscado: dias sem aulas.'}
            </p>
          </div>
        )}
        {atual === 'semana' && (
          <HorarioSemana estado={estado} planos={planos} hoje={hoje} telemovel={telemovel} atualizar={atualizar} onAbrir={(d, m) => setAberto({ d, m })} onIrDisciplinas={() => setSep('horario')} onExportar={() => setExportar('horario')} />
        )}
        {atual === 'horario' && (
          <HorarioView estado={estado} planos={planos} temposHorario={temposH} aberta={editar} setAberta={setEditar} atualizar={atualizar} onExemplo={carregarExemplo} />
        )}
        {atual === 'semaulas' && <Ausencias estado={estado} atualizar={atualizar} telemovel={telemovel} />}
        {atual === 'calendario' && <CalendarioView estado={estado} atualizar={atualizar} />}
        {atual === 'catalogo' && <CatalogoView estado={estado} atualizar={atualizar} />}
        {atual === 'reunioes' && (vistaAgenda === 'reunioes'
          ? <ReunioesView estado={estado} hoje={hoje} telemovel={telemovel} atualizar={atualizar} seletor={seletorAgenda} />
          : <TarefasView
            estado={estado}
            hoje={hoje}
            onAlternar={alternarTarefa}
            onAbrir={(d, m) => setAberto({ d, m })}
            onNova={() => setFormTarefa({})}
            onEditar={(dId, mId, tarefa) => setFormTarefa({ inicial: { dId, mId, tarefa } })}
            telemovel={telemovel}
            seletor={seletorAgenda}
          />)}
        {atual === 'turma' && <TurmaView estado={estado} hoje={hoje} atualizar={atualizar} onAbrirTarefa={(d, m) => setAberto({ d, m })} />}
        {!telemovel && <footer className="creditos rodape">Desenvolvido por Spiga</footer>}
      </main>

      {pdf && (
        <ExportarDialog
          estado={estado}
          planos={ordenados}
          hoje={hoje}
          turma={filtroTurma || undefined}
          tipo={pdf}
          campoMinutos={campoMinutos || undefined}
          onFechar={() => setExportar(null)}
        />
      )}

      {planoAberto && pmAberto && (
        <ModuloPanel
          key={pmAberto.modulo.id}
          plano={planoAberto}
          pm={pmAberto}
          calendario={estado.calendario}
          hoje={hoje}
          onMudar={(f) => mudarModulo(aberto!.d, aberto!.m, f)}
          onFechar={() => setAberto(null)}
          onEditar={() => { setEditar(aberto!.d); setAberto(null); setSep('horario'); }}
          soLeitura={telemovel}
        />
      )}

      {formTarefa && (
        <TarefaForm
          estado={estado}
          inicial={formTarefa.inicial}
          onGravar={gravarTarefa}
          onApagar={formTarefa.inicial ? () => apagarTarefa(formTarefa.inicial!) : undefined}
          onFechar={() => setFormTarefa(null)}
        />
      )}
      {copias && (
        <CopiasDialog
          comConta={!!conta.email}
          onFechar={() => setCopias(false)}
          onRepor={(e) => { guardarCopia(estado, 'Antes de repor uma cópia'); setEstado(e); setCopias(false); }}
        />
      )}
      {transfer === 'conta' && (
        <ContaDialog
          email={conta.email}
          info={conta.info}
          onEntrou={async () => { await conta.aposEntrar(); setSep('cronograma'); }}
          onSair={() => { conta.terminar(); fecharTransfer(); }}
          onSincronizar={() => conta.sincronizar()}
          onFechar={fecharTransfer}
        />
      )}
      {transfer === 'enviar' && <EnviarDialog estado={estado} onFechar={fecharTransfer} />}
      {transfer === 'sync' && (
        <SyncDialog
          sync={sync}
          onLigar={(token) => enviarAgora(token)}
          onDesligar={() => setSync((x) => ({ ...x, token: undefined, erro: undefined }))}
          onFechar={fecharTransfer}
        />
      )}
      {transfer === 'receber' && (
        <ReceberDialog
          inicial={dadosLink}
          onFechar={fecharTransfer}
          onLigarSync={(gistId) => {
            setSync((x) => ({ ...x, gistId, token: undefined, etag: undefined, erro: undefined }));
            fecharTransfer();
            setSep('cronograma');
          }}
          onAplicar={(p) => {
            atualizar((e) => aplicarPacote(e, p));
            fecharTransfer();
            setSep('cronograma');
          }}
        />
      )}
    </div>
  );
}
