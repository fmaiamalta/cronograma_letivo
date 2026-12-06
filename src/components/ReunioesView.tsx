import { useState } from 'react';
import { DIAS_SEMANA, fmtLong, uid, weekday } from '../lib/dates';
import { lerFicheiro } from '../lib/fileText';
import { lerReunioes, lerReunioesDocumento, linhasDoDocumento, type ReuniaoLida } from '../lib/reunioes';
import type { Estado, ISODate, Reuniao } from '../lib/types';
import { IconEdit, IconTrash } from './icons';
import { ZonaZoom } from './ZonaZoom';

interface Props {
  estado: Estado;
  hoje: ISODate;
  telemovel: boolean;
  atualizar: (f: (e: Estado) => Estado) => void;
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const TIPOS = ['Conselho de turma', 'Conselho de turma intercalar', 'Conselho de turma de avaliação', 'Reunião de departamento', 'Reunião de grupo', 'Reunião com encarregados de educação', 'Conselho pedagógico', 'Reunião'];

const chave = (r: Reuniao) => `${r.data}|${r.hora ?? ''}|${r.turma ?? ''}|${r.titulo}`;

/**
 * Reuniões: lê o calendário da escola (PDF ou imagem), fica só com as turmas
 * que estão na app e mostra-as por data. Também se escrevem e corrigem à mão.
 */
export function ReunioesView({ estado, hoje, telemovel, atualizar }: Props) {
  const reunioes = [...(estado.reunioes ?? [])].sort((a, b) => a.data.localeCompare(b.data) || (a.hora ?? '').localeCompare(b.hora ?? ''));
  const turmas = [...new Set(estado.disciplinas.map((d) => d.turma).filter(Boolean))].sort();
  const anoInicial = Number(estado.calendario.anoLetivo.slice(0, 4)) || Number(estado.calendario.inicio.slice(0, 4));
  const [aLer, setALer] = useState<string | null>(null);
  const [lidas, setLidas] = useState<{ lista: ReuniaoLida[]; escolhidas: Set<string>; origem: string; texto: string[] } | null>(null);
  const [form, setForm] = useState<Reuniao | null>(null);
  const [verPassadas, setVerPassadas] = useState(false);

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

  const proximas = reunioes.filter((r) => r.data >= hoje);
  const passadas = reunioes.filter((r) => r.data < hoje);
  const porMes = (lista: Reuniao[]) => {
    const m = new Map<string, Reuniao[]>();
    for (const r of lista) m.set(r.data.slice(0, 7), [...(m.get(r.data.slice(0, 7)) ?? []), r]);
    return [...m.entries()];
  };
  const quando = (r: Reuniao) => `${DIAS_SEMANA[weekday(r.data)]}, ${Number(r.data.slice(8, 10))}`;

  const linha = (r: Reuniao, passada: boolean) => (
    <li key={r.id} className={'reuniao' + (passada ? ' passada' : '') + (r.data === hoje ? ' hoje' : '')}>
      <span className="reuniao-dia">{quando(r)}</span>
      <span className="reuniao-hora">{r.hora ? r.hora.replace(':', 'h') : '—'}{r.fim && <small>{r.fim.replace(':', 'h')}</small>}</span>
      <span className="reuniao-txt">
        <strong>{r.titulo}</strong>
        <small>{[r.turma, r.local].filter(Boolean).join(' · ')}</small>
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
          <h1>Reuniões</h1>
          <p className="muted">Calendário de reuniões da escola (PDF ou imagem): ficam só as das turmas da app.</p>
        </div>
        <div className="row wrap">
          <label className="btn primary">
            {aLer ?? 'Ler documento'}
            <input type="file" hidden accept=".pdf,application/pdf,image/*,.docx,.txt" disabled={!!aLer} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) ler(f); }} />
          </label>
          <button className="btn" onClick={() => setForm({ id: uid(), data: hoje, titulo: 'Conselho de turma', turma: turmas[0] })}>+ Reunião</button>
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

      {form && <ReuniaoForm inicial={form} turmas={turmas} onGravar={gravar} onFechar={() => setForm(null)} />}

      {!reunioes.length && !lidas && (
        <div className="empty">
          <p>Sem reuniões.</p>
          <p className="small muted">Ler o calendário de reuniões da escola, ou acrescentar à mão.</p>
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

function ReuniaoForm({ inicial, turmas, onGravar, onFechar }: { inicial: Reuniao; turmas: string[]; onGravar: (r: Reuniao) => void; onFechar: () => void }) {
  const [r, setR] = useState(inicial);
  const set = <K extends keyof Reuniao>(k: K, v: Reuniao[K]) => setR((x) => ({ ...x, [k]: v }));
  return (
    <div className="sheet-backdrop center" onClick={onFechar}>
      <form className="dialog" role="dialog" aria-modal="true" aria-label="Reunião" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (r.data && r.titulo.trim()) onGravar({ ...r, titulo: r.titulo.trim() }); }}>
        <h2>Reunião</h2>
        <label>Tipo
          <input list="tipos-reuniao" value={r.titulo} onChange={(e) => set('titulo', e.target.value)} />
          <datalist id="tipos-reuniao">{TIPOS.map((t) => <option key={t} value={t} />)}</datalist>
        </label>
        <div className="grid-2">
          <label>Data<input type="date" value={r.data} onChange={(e) => set('data', e.target.value)} /></label>
          <label>Hora<input type="time" value={r.hora ?? ''} onChange={(e) => set('hora', e.target.value || undefined)} /></label>
        </div>
        <div className="grid-2">
          <label>Turma
            <input list="turmas-reuniao" value={r.turma ?? ''} onChange={(e) => set('turma', e.target.value || undefined)} placeholder="(nenhuma)" />
            <datalist id="turmas-reuniao">{turmas.map((t) => <option key={t} value={t} />)}</datalist>
          </label>
          <label>Local<input value={r.local ?? ''} onChange={(e) => set('local', e.target.value || undefined)} placeholder="Sala" /></label>
        </div>
        <div className="row wrap end">
          <button type="button" className="btn" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="btn primary">Gravar</button>
        </div>
      </form>
    </div>
  );
}
