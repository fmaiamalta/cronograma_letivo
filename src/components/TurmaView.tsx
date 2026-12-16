import { useMemo, useState } from 'react';
import { fmtLong, uid } from '../lib/dates';
import { NOMES_SUGERIDOS, normalizarUrl, origemUrl } from '../lib/ligacoes';
import { normTurma } from '../lib/reunioes';
import type { Estado, Ligacao } from '../lib/types';
import { IconEdit, IconTrash } from './icons';

interface Props {
  estado: Estado;
  hoje: string;
  atualizar: (f: (e: Estado) => Estado) => void;
  onAbrirTarefa: (disciplinaId: string, moduloId: string) => void;
}

const CHAVE = 'cronograma.turma';
const porSemana = (n: number) => `${n} ${n === 1 ? 'tempo' : 'tempos'} por semana`;
const lerTurma = () => { try { return localStorage.getItem(CHAVE) ?? ''; } catch { return ''; } };
const gravarTurma = (t: string) => { try { localStorage.setItem(CHAVE, t); } catch { /* sem armazenamento */ } };

export function TurmaView({ estado, hoje, atualizar, onAbrirTarefa }: Props) {
  const ligacoes = estado.ligacoes ?? [];
  // Turmas do professor (uma vez cada, "12M" e "12.º M" são a mesma) e as que só aparecem nos links.
  const turmas = useMemo(() => {
    const vistas = new Map<string, string>();
    for (const t of [...estado.disciplinas.map((d) => d.turma), ...ligacoes.map((l) => l.turma ?? '')]) {
      if (t && !vistas.has(normTurma(t))) vistas.set(normTurma(t), t);
    }
    return [...vistas.values()].sort((a, b) => a.localeCompare(b, 'pt', { numeric: true }));
  }, [estado.disciplinas, ligacoes]);
  const [escolhida, setEscolhida] = useState(() => lerTurma());
  const turma = turmas.find((t) => normTurma(t) === normTurma(escolhida)) ?? turmas[0] ?? '';
  const escolher = (t: string) => { setEscolhida(t); gravarTurma(t); };
  const [form, setForm] = useState<Ligacao | null>(null);

  const daTurma = (t?: string) => !!t && !!turma && normTurma(t) === normTurma(turma);
  const linksTurma = ligacoes.filter((l) => daTurma(l.turma));
  const linksGerais = ligacoes.filter((l) => !l.turma);
  const disciplinas = estado.disciplinas.filter((d) => daTurma(d.turma));
  const reunioes = (estado.reunioes ?? []).filter((r) => daTurma(r.turma) && r.data >= hoje).sort((a, b) => (a.data + (a.hora ?? '')).localeCompare(b.data + (b.hora ?? ''))).slice(0, 5);
  const tarefas = disciplinas.flatMap((d) => d.modulos.flatMap((m) => m.tarefas.filter((t) => !t.feita).map((t) => ({ t, d, m }))))
    .sort((a, b) => (a.t.data ?? '9999').localeCompare(b.t.data ?? '9999')).slice(0, 6);

  const gravar = (l: Ligacao) => {
    atualizar((e) => {
      const lista = e.ligacoes ?? [];
      return { ...e, ligacoes: lista.some((x) => x.id === l.id) ? lista.map((x) => (x.id === l.id ? l : x)) : [...lista, l] };
    });
    setForm(null);
  };
  const apagar = (id: string) => { atualizar((e) => ({ ...e, ligacoes: (e.ligacoes ?? []).filter((x) => x.id !== id) })); setForm(null); };

  const lista = (ls: Ligacao[], vazio: string) => ls.length === 0
    ? <p className="muted small">{vazio}</p>
    : (
      <ul className="ligacoes">
        {ls.map((l) => (
          <li key={l.id}>
            <a href={l.url} target="_blank" rel="noopener noreferrer">
              <strong>{l.nome}</strong>
              <small>{origemUrl(l.url)}</small>
            </a>
            <button className="icon-btn" onClick={() => setForm(l)} aria-label={`Editar ${l.nome}`}><IconEdit /></button>
          </li>
        ))}
      </ul>
    );

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Turma</h1>
          <p className="muted">Links para os documentos na drive da escola (OneDrive, Teams, SharePoint, Google Drive…). Os ficheiros ficam lá; aqui só o atalho.</p>
        </div>
        <div className="row wrap">
          {turmas.length > 0 && (
            <select value={turma} onChange={(e) => escolher(e.target.value)} aria-label="Turma">
              {turmas.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          <button className="btn primary" onClick={() => setForm({ id: uid(), nome: '', url: '', turma: turma || undefined })}>+ Link</button>
        </div>
      </div>

      {turma && (
        <section className="card plain">
          <h2>Documentos do {turma}</h2>
          {lista(linksTurma, 'Sem links. Ex.: a pasta da turma no Teams, o plano de turma, as atas.')}
        </section>
      )}

      <section className="card plain">
        <h2>Gerais</h2>
        {lista(linksGerais, 'Para todas as turmas. Ex.: a pasta dos modelos, a legislação, os documentos do DT.')}
      </section>

      {turma && (disciplinas.length > 0 || reunioes.length > 0 || tarefas.length > 0) && (
        <section className="card plain turma-resumo">
          <h2>Na app</h2>
          {disciplinas.length > 0 && (
            <ul className="turma-disc">
              {disciplinas.map((d) => (
                <li key={d.id} style={{ ['--cor' as string]: d.cor }}><span className="dot" /> {d.nome} <small className="muted">· {porSemana(d.tempos.reduce((s, t) => s + t, 0))}</small></li>
              ))}
            </ul>
          )}
          {reunioes.length > 0 && <>
            <h3>Próximas reuniões</h3>
            <ul className="turma-lista">
              {reunioes.map((r) => <li key={r.id}><span>{fmtLong(r.data)}{r.hora ? ` · ${r.hora}` : ''}</span> {r.titulo}</li>)}
            </ul>
          </>}
          {tarefas.length > 0 && <>
            <h3>Tarefas por fazer</h3>
            <ul className="turma-lista">
              {tarefas.map(({ t, d, m }) => (
                <li key={t.id}>
                  <span>{t.data ? fmtLong(t.data) : 'Sem data'}</span>
                  <button className="link-btn" onClick={() => onAbrirTarefa(d.id, m.id)}>{t.titulo}</button>
                </li>
              ))}
            </ul>
          </>}
        </section>
      )}

      {form && <LigacaoForm inicial={form} turmas={turmas} novo={!ligacoes.some((l) => l.id === form.id)} onGravar={gravar} onApagar={() => apagar(form.id)} onFechar={() => setForm(null)} />}
    </div>
  );
}

function LigacaoForm({ inicial, turmas, novo, onGravar, onApagar, onFechar }: { inicial: Ligacao; turmas: string[]; novo: boolean; onGravar: (l: Ligacao) => void; onApagar: () => void; onFechar: () => void }) {
  const [l, setL] = useState(inicial);
  const [erro, setErro] = useState('');
  const submeter = (e: React.FormEvent) => {
    e.preventDefault();
    const url = normalizarUrl(l.url);
    if (!url) { setErro('O link não parece um endereço web. Copia-o da drive (Partilhar › Copiar link).'); return; }
    onGravar({ ...l, url, nome: l.nome.trim() || origemUrl(url) });
  };
  return (
    <div className="sheet-backdrop center" onClick={onFechar}>
      <form className="dialog dialog-form" role="dialog" aria-modal="true" aria-label="Link" onClick={(e) => e.stopPropagation()} onSubmit={submeter}>
        <h2>{novo ? 'Novo link' : 'Link'}</h2>
        <label>Nome
          <input value={l.nome} onChange={(e) => setL({ ...l, nome: e.target.value })} list="nomes-ligacao" placeholder="Ex.: Atas" autoFocus={novo} />
          <datalist id="nomes-ligacao">{NOMES_SUGERIDOS.map((n) => <option key={n} value={n} />)}</datalist>
        </label>
        <label>Link
          <input value={l.url} onChange={(e) => { setL({ ...l, url: e.target.value }); setErro(''); }} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="https://…sharepoint.com/…" />
        </label>
        {erro && <p className="warn small">{erro}</p>}
        <label>Turma
          <select value={l.turma ?? ''} onChange={(e) => setL({ ...l, turma: e.target.value || undefined })}>
            <option value="">Geral (todas as turmas)</option>
            {turmas.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <div className="row wrap end">
          {!novo && <button type="button" className="btn danger" onClick={onApagar}><IconTrash /> Apagar</button>}
          <button type="button" className="btn" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="btn primary">Gravar</button>
        </div>
      </form>
    </div>
  );
}
