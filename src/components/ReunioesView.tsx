import { useState } from 'react';
import { disciplinaDaTurma } from '../lib/cores';
import { DIAS_SEMANA, fmtLong, uid, weekday } from '../lib/dates';
import { lerFicheiro } from '../lib/fileText';
import { lerEscala, lerReunioes, lerReunioesDocumento, linhasDoDocumento, type ReuniaoLida } from '../lib/reunioes';
import type { Estado, ISODate, Reuniao } from '../lib/types';
import { IconEdit, IconTrash } from './icons';
import { ZonaZoom } from './ZonaZoom';

interface Props {
  /** Escolha Reuniões | Tarefas, por cima do título. */
  seletor?: React.ReactNode;
  estado: Estado;
  hoje: ISODate;
  telemovel: boolean;
  atualizar: (f: (e: Estado) => Estado) => void;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SERVICOS = ['Vigilância', 'Secretariado de exames', 'Coadjuvação', 'Substituição', 'Apoio', 'Biblioteca', 'Permanência'];
/** Tipos de reunião, por grupos (lista com setas; "Outro…" deixa escrever). */
const GRUPOS_TIPOS: [string, string[]][] = [
  ['Conselhos de turma', ['Conselho de turma', 'Conselho de turma intercalar', 'Conselho de turma de avaliação', 'Conselho de turma disciplinar']],
  ['Coordenação', ['Reunião de diretores de turma', 'Reunião de departamento', 'Reunião de grupo', 'Reunião de coordenação de curso', 'Equipa pedagógica', 'Equipa multidisciplinar (EMAEI)']],
  ['Órgãos da escola', ['Conselho pedagógico', 'Conselho geral', 'Reunião geral de professores']],
  ['Pais e encarregados de educação', ['Reunião de pais', 'Reunião com encarregados de educação', 'Atendimento a encarregado de educação']],
  ['Outras', ['Júri da PAP', 'Reunião de equipa', 'Ação de formação', 'Reunião']],
];
const TIPOS = GRUPOS_TIPOS.flatMap(([, l]) => l);

const chave = (r: Reuniao) => `${r.data}|${r.hora ?? ''}|${r.turma ?? ''}|${r.titulo}`;

/**
 * Reuniões: lê o calendário da escola (PDF ou imagem), fica só com as turmas
 * que estão na app e mostra-as por data. Também se escrevem e corrigem à mão.
 */
export function ReunioesView({ estado, hoje, telemovel, atualizar , seletor }: Props) {
  const reunioes = [...(estado.reunioes ?? [])].sort((a, b) => a.data.localeCompare(b.data) || (a.hora ?? '').localeCompare(b.hora ?? ''));
  const turmas = [...new Set(estado.disciplinas.map((d) => d.turma).filter(Boolean))].sort();
  const anoInicial = Number(estado.calendario.anoLetivo.slice(0, 4)) || Number(estado.calendario.inicio.slice(0, 4));
  const [aLer, setALer] = useState<string | null>(null);
  const [lidas, setLidas] = useState<{ lista: ReuniaoLida[]; escolhidas: Set<string>; origem: string; texto: string[] } | null>(null);
  const [form, setForm] = useState<Reuniao | null>(null);
  const [verPassadas, setVerPassadas] = useState(false);
  const [filtro, setFiltro] = useState<'tudo' | 'reuniao' | 'servico'>('tudo');
  const doFiltro = (r: Reuniao) => filtro === 'tudo' || (r.tipo ?? 'reuniao') === filtro;

  const ler = async (f: File) => {
    setALer('A ler o documento...');
    try {
      const { texto, itens } = await lerFicheiro(f, setALer);
      const linhas = linhasDoDocumento(texto, itens);
      // PDF em tabela (Data | Hora | Turma | Sala, com células unidas): lê-se pelas colunas e traços.
      let lista: ReuniaoLida[] | null = null;
      if (itens?.length) {
        const { paginasDePDF } = await import('../lib/fileText');
        const paginas = await paginasDePDF(f);
        lista = lerReunioesDocumento(paginas.map((p) => ({ itens: p.itens, tracos: p.segmentos })), turmas, anoInicial, f.name);
      }
      if (!lista?.length) lista = lerReunioes(linhas, turmas, anoInicial, f.name).map((r) => ({ ...r, exata: true }));
      // Escala de serviço: as linhas com o nome do docente (Disciplinas › Docente).
      if (estado.docente) lista = [...lista, ...lerEscala(linhas, estado.docente, anoInicial, f.name).map((r) => ({ ...r, exata: true }))];
      // As turmas parecidas (D9A para 9A) ficam por marcar: confirma-se à mão.
      setLidas({ lista, escolhidas: new Set(lista.filter((r) => r.exata).map((r) => r.id)), origem: f.name, texto: linhas });
    } catch (e) {
      alert(`Não foi possível ler o documento: ${(e as Error).message}`);
    } finally {
      setALer(null);
    }
  };

  const juntar = () => {
    if (!lidas) return;
    atualizar((e) => {
      const atuais = e.reunioes ?? [];
      const ja = new Set(atuais.map(chave));
      const novas = lidas.lista.filter((r) => lidas.escolhidas.has(r.id) && !ja.has(chave(r))).map(({ exata: _e, ...r }) => r);
      return { ...e, reunioes: [...atuais, ...novas] };
    });
    setLidas(null);
  };

  const gravar = (r: Reuniao) => {
    atualizar((e) => {
      const atuais = e.reunioes ?? [];
      return { ...e, reunioes: atuais.some((x) => x.id === r.id) ? atuais.map((x) => (x.id === r.id ? r : x)) : [...atuais, r] };
    });
    setForm(null);
  };
  const apagar = (id: string) => atualizar((e) => ({ ...e, reunioes: (e.reunioes ?? []).filter((x) => x.id !== id) }));

  const proximas = reunioes.filter((r) => r.data >= hoje && doFiltro(r));
  const passadas = reunioes.filter((r) => r.data < hoje && doFiltro(r));
  const porMes = (lista: Reuniao[]) => {
    const m = new Map<string, Reuniao[]>();
    for (const r of lista) m.set(r.data.slice(0, 7), [...(m.get(r.data.slice(0, 7)) ?? []), r]);
    return [...m.entries()];
  };
  const quando = (r: Reuniao) => `${DIAS_SEMANA[weekday(r.data)]}, ${Number(r.data.slice(8, 10))}`;

  const linha = (r: Reuniao, passada: boolean) => (
    <li key={r.id} className={'reuniao' + (passada ? ' passada' : '') + (r.data === hoje ? ' hoje' : '') + (r.tipo === 'servico' ? ' servico' : '')}
      style={{ ['--cor' as string]: r.tipo === 'servico' ? 'var(--cor-servico)' : disciplinaDaTurma(estado.disciplinas, r.turma)?.cor }}>
      <span className="reuniao-dia">{quando(r)}</span>
      <span className="reuniao-hora">{r.hora ? r.hora.replace(':', 'h') : '—'}{r.fim && <small>{r.fim.replace(':', 'h')}</small>}</span>
      <span className="reuniao-txt">
        <strong>{r.tipo === 'servico' && <span className="etiqueta-servico">Serviço</span>}{r.titulo}</strong>
        <small>{[r.turma, r.funcao, r.local].filter(Boolean).join(' · ')}</small>
      </span>
      <span className="reuniao-acoes">
        <button className="icon-btn" onClick={() => setForm(r)} aria-label={`Editar ${r.titulo} de ${fmtLong(r.data)}`}><IconEdit /></button>
        <button className="icon-btn" onClick={() => apagar(r.id)} aria-label={`Apagar ${r.titulo} de ${fmtLong(r.data)}`}><IconTrash /></button>
      </span>
    </li>
  );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          {seletor}
          <h1>Agenda</h1>
          <p className="muted">Reuniões e escala de serviço da escola (PDF ou imagem): ficam só as das turmas da app e as do docente.</p>
        </div>
        <div className="row wrap">
          <label className="btn primary">
            {aLer ?? 'Ler documento'}
            <input type="file" hidden accept=".pdf,application/pdf,image/*,.docx,.txt" disabled={!!aLer} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) ler(f); }} />
          </label>
          <button className="btn" onClick={() => setForm({ id: uid(), data: hoje, titulo: 'Conselho de turma', turma: turmas[0] })}>+ Marcação</button>
        </div>
      </div>

      {lidas && (
        <div className="sheet-backdrop center" onClick={() => setLidas(null)}>
          <section className="dialog importar-horario" role="dialog" aria-modal="true" aria-label="Reuniões encontradas" onClick={(e) => e.stopPropagation()}>
            <h2>{lidas.origem}</h2>
            {lidas.lista.length ? (
              <>
                <p className="small muted">{lidas.lista.length} {lidas.lista.length === 1 ? 'reunião' : 'reuniões'} das turmas {turmas.join(', ')}.
                  {lidas.lista.some((r) => !r.exata) && ' As de nome parecido (ex.: D9A ou G9A para 9A) vêm por marcar: marca só a tua.'}</p>
                <ul className="importar-lista">
                  {lidas.lista.map((r) => (
                    <li key={r.id}>
                      <label className="check-linha">
                        <input type="checkbox" checked={lidas.escolhidas.has(r.id)} onChange={() => setLidas((l) => {
                          if (!l) return l;
                          const s = new Set(l.escolhidas);
                          if (s.has(r.id)) s.delete(r.id); else s.add(r.id);
                          return { ...l, escolhidas: s };
                        })} />
                        <span><strong>{fmtLong(r.data)}{r.hora ? ` ${r.hora.replace(':', 'h')}${r.fim ? `–${r.fim.replace(':', 'h')}` : ''}` : ''}</strong> · {r.turma} · {r.titulo}{r.local ? ` · ${r.local}` : ''}{!r.exata && <em className="warn"> · confirmar a turma</em>}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="warn">Nenhuma reunião das turmas da app ({turmas.join(', ') || 'sem turmas'}) neste documento.</p>
            )}
            <details className="texto-lido">
              <summary className="small muted">Ver o texto lido ({lidas.texto.length} linhas)</summary>
              <pre>{lidas.texto.slice(0, 200).join('\n')}</pre>
            </details>
            <div className="row end">
              <button className="btn" onClick={() => setLidas(null)}>Cancelar</button>
              {lidas.lista.length > 0 && <button className="btn primary" onClick={juntar} disabled={!lidas.escolhidas.size}>Juntar</button>}
            </div>
          </section>
        </div>
      )}

      {form && <ReuniaoForm inicial={form} turmas={turmas} onGravar={gravar} onApagar={(estado.reunioes ?? []).some((x) => x.id === form.id) ? () => { apagar(form.id); setForm(null); } : undefined} onFechar={() => setForm(null)} />}

      {!estado.docente && <p className="small muted">Para ler escalas de serviço: nome do docente em Disciplinas.</p>}
      {reunioes.length > 0 && (
        <div className="seg agenda-filtro" role="radiogroup" aria-label="Mostrar">
          {([['tudo', 'Tudo'], ['reuniao', 'Reuniões'], ['servico', 'Serviço']] as const).map(([v, n]) => (
            <button key={v} type="button" role="radio" aria-checked={filtro === v} className={filtro === v ? 'on' : ''} onClick={() => setFiltro(v)}>{n}</button>
          ))}
        </div>
      )}
      {!reunioes.length && !lidas && (
        <div className="empty">
          <p>Agenda vazia.</p>
          <p className="small muted">Ler o calendário de reuniões ou a escala de serviço da escola, ou acrescentar à mão.</p>
        </div>
      )}

      <ZonaZoom ativa={telemovel}>
        {porMes(proximas).map(([mes, lista]) => (
          <section key={mes} className="card plain reunioes-mes">
            <h2>{MESES[Number(mes.slice(5, 7)) - 1]} {mes.slice(0, 4)}</h2>
            <ul className="reunioes-lista">{lista.map((r) => linha(r, false))}</ul>
          </section>
        ))}
        {passadas.length > 0 && (
          <section className="card plain reunioes-mes">
            <button className="link-btn" onClick={() => setVerPassadas((v) => !v)}>{verPassadas ? 'Esconder' : 'Ver'} as que já passaram ({passadas.length})</button>
            {verPassadas && <ul className="reunioes-lista">{passadas.map((r) => linha(r, true))}</ul>}
          </section>
        )}
      </ZonaZoom>
    </div>
  );
}

export function ReuniaoForm({ inicial, turmas, onGravar, onApagar, onFechar }: { inicial: Reuniao; turmas: string[]; onGravar: (r: Reuniao) => void; onApagar?: () => void; onFechar: () => void }) {
  const [r, setR] = useState(inicial);
  // Turma que não é das do professor (ex.: lida de um documento): fica no campo de texto.
  const [outroTipo, setOutroTipo] = useState(!!inicial.titulo && !(inicial.tipo === 'servico' ? SERVICOS : TIPOS).includes(inicial.titulo));
  const [outraTurma, setOutraTurma] = useState(!!inicial.turma && !turmas.includes(inicial.turma));
  const set = <K extends keyof Reuniao>(k: K, v: Reuniao[K]) => setR((x) => ({ ...x, [k]: v }));
  return (
    <div className="sheet-backdrop center" onClick={onFechar}>
      <form className="dialog" role="dialog" aria-modal="true" aria-label="Reunião" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (r.data && r.titulo.trim()) onGravar({ ...r, titulo: r.titulo.trim() }); }}>
        <h2>{r.tipo === 'servico' ? 'Serviço' : 'Reunião'}</h2>
        <div className="seg" role="radiogroup" aria-label="Tipo de marcação">
          <button type="button" role="radio" aria-checked={r.tipo !== 'servico'} className={r.tipo !== 'servico' ? 'on' : ''} onClick={() => { if (r.tipo === 'servico') setOutroTipo(false); setR((x) => ({ ...x, tipo: undefined, titulo: x.tipo === 'servico' ? 'Conselho de turma' : x.titulo })); }}>Reunião</button>
          <button type="button" role="radio" aria-checked={r.tipo === 'servico'} className={r.tipo === 'servico' ? 'on' : ''} onClick={() => { if (r.tipo !== 'servico') setOutroTipo(false); setR((x) => ({ ...x, tipo: 'servico', titulo: x.tipo === 'servico' ? x.titulo : 'Vigilância' })); }}>Serviço</button>
        </div>
        <label>{r.tipo === 'servico' ? 'Serviço' : 'Tipo'}
          <select value={outroTipo ? '__outro' : r.titulo} onChange={(e) => {
            const v = e.target.value;
            if (v === '__outro') { setOutroTipo(true); set('titulo', ''); }
            else { setOutroTipo(false); set('titulo', v); }
          }}>
            {r.tipo === 'servico'
              ? SERVICOS.map((t) => <option key={t} value={t}>{t}</option>)
              : GRUPOS_TIPOS.map(([g, l]) => <optgroup key={g} label={g}>{l.map((t) => <option key={t} value={t}>{t}</option>)}</optgroup>)}
            <option value="__outro">Outro…</option>
          </select>
          {outroTipo && <input value={r.titulo} onChange={(e) => set('titulo', e.target.value)} placeholder={r.tipo === 'servico' ? 'Qual serviço' : 'Qual reunião'} aria-label="Outro tipo" autoFocus />}
        </label>
        <div className="grid-2">
          <label>Data<input type="date" value={r.data} onChange={(e) => set('data', e.target.value)} /></label>
          <label>Hora<input type="time" value={r.hora ?? ''} onChange={(e) => set('hora', e.target.value || undefined)} /></label>
        </div>
        <div className="grid-2">
          <label>Até<input type="time" value={r.fim ?? ''} onChange={(e) => set('fim', e.target.value || undefined)} /></label>
          {r.tipo === 'servico' && <label>Função<input value={r.funcao ?? ''} onChange={(e) => set('funcao', e.target.value || undefined)} placeholder="Vigilante, suplente" /></label>}
        </div>
        <div className="grid-2">
          <label>Turma
            {/* As turmas do professor numa lista; "Outra" deixa escrever uma que não está na app. */}
            <select value={outraTurma ? '__outra' : r.turma ?? ''} onChange={(e) => {
              const v = e.target.value;
              if (v === '__outra') { setOutraTurma(true); set('turma', undefined); }
              else { setOutraTurma(false); set('turma', v || undefined); }
            }}>
              <option value="">(nenhuma)</option>
              {turmas.map((t) => <option key={t} value={t}>{t}</option>)}
              <option value="__outra">Outra…</option>
            </select>
            {outraTurma && <input value={r.turma ?? ''} onChange={(e) => set('turma', e.target.value || undefined)} placeholder="Turma" aria-label="Outra turma" autoFocus />}
          </label>
          <label>Local<input value={r.local ?? ''} onChange={(e) => set('local', e.target.value || undefined)} placeholder="Sala" /></label>
        </div>
        <div className="row wrap end">
          {onApagar && <button type="button" className="btn danger" onClick={onApagar}>Apagar</button>}
          <button type="button" className="btn" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="btn primary">Gravar</button>
        </div>
      </form>
    </div>
  );
}
