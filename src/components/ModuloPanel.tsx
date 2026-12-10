import { useState } from 'react';
import { fmtLong, fmtShort, todayISO, uid } from '../lib/dates';
import { aulasPorPeriodo, dadoDoTotal, quantidade, type PlanoDisciplina, type PlanoModulo } from '../lib/engine';
import type { CalendarioEscolar, Modulo, Tarefa } from '../lib/types';
import { IconTrash } from './icons';
import { corDoMotivo } from '../lib/cores';

interface Props {
  plano: PlanoDisciplina;
  pm: PlanoModulo;
  calendario: CalendarioEscolar;
  hoje: string;
  onMudar: (f: (m: Modulo) => Modulo) => void;
  onFechar: () => void;
  onEditar: () => void;
  /** Telemóvel: só consulta e marcar tarefas como feitas. */
  soLeitura?: boolean;
}

export function ModuloPanel({ plano, pm, calendario, hoje, onMudar, onFechar, onEditar, soLeitura }: Props) {
  const m = pm.modulo;
  const [titulo, setTitulo] = useState('');
  const [data, setData] = useState(pm.inicio && pm.inicio > hoje ? pm.inicio : todayISO());
  const [verAulas, setVerAulas] = useState(false);
  // No profissional, em horas; no ensino geral, em tempos.
  const q = (t: number) => quantidade(t, plano.disciplina, calendario);
  const pct = pm.totalTempos ? Math.round((pm.dados / pm.totalTempos) * 100) : 0;

  const mudarTarefa = (id: string, f: (t: Tarefa) => Tarefa | null) =>
    onMudar((mod) => ({ ...mod, tarefas: mod.tarefas.map((t) => (t.id === id ? f(t) : t)).filter(Boolean) as Tarefa[] }));

  const adicionar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim()) return;
    onMudar((mod) => ({ ...mod, tarefas: [...mod.tarefas, { id: uid(), titulo: titulo.trim(), data: data || undefined, feita: false }] }));
    setTitulo('');
  };

  const tarefas = [...m.tarefas].sort((a, b) => (a.data ?? '9999').localeCompare(b.data ?? '9999'));

  return (
    <div className="sheet-backdrop" onClick={onFechar}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={m.nome} onClick={(e) => e.stopPropagation()} style={{ ['--cor' as string]: plano.disciplina.cor }}>
        <header className="sheet-head">
          <div>
            <small>{plano.disciplina.turma} | {plano.disciplina.nome}</small>
            <h2>{m.codigo ? `${m.codigo} · ` : ''}{m.nome}</h2>
          </div>
          <button className="icon-btn" onClick={onFechar} aria-label="Fechar">✕</button>
        </header>

        <dl className="facts">
          <div><dt>Início</dt><dd>{pm.inicio ? fmtLong(pm.inicio) : '—'}</dd></div>
          <div><dt>Fim</dt><dd>{pm.fim ? fmtLong(pm.fim) : '—'}</dd></div>
          <div><dt>Duração</dt><dd>{q(pm.totalTempos)}</dd></div>
          <div><dt>Aulas</dt><dd>{pm.sessoes.length}</dd></div>
        </dl>

        <div className="progress-block">
          <div className="progress-label">
            <span>Dados até hoje</span>
            <strong>{dadoDoTotal(pm.dados, pm.totalTempos, plano.disciplina, calendario)} ({pct}%)</strong>
          </div>
          <div className="progress"><span style={{ width: `${pct}%` }} /></div>
          {pm.emFalta > 0 && <p className="warn">Faltam {q(pm.emFalta)} que não cabem até ao fim do ano letivo.</p>}
        </div>

        {m.anual && (() => {
          // Ensino geral: aulas previstas (com os dias sem aulas), dadas e sem aulas, por período.
          const linhas = aulasPorPeriodo(plano, calendario, hoje);
          const tot = linhas.reduce((a, l) => ({ ...a, previstos: a.previstos + l.previstos, aulasPrevistas: a.aulasPrevistas + l.aulasPrevistas, dados: a.dados + l.dados, aulasDadas: a.aulasDadas + l.aulasDadas, perdidos: a.perdidos + l.perdidos, aulasPerdidas: a.aulasPerdidas + l.aulasPerdidas }),
            { nome: 'Ano', inicio: plano.inicio, fim: plano.fim, previstos: 0, aulasPrevistas: 0, dados: 0, aulasDadas: 0, perdidos: 0, aulasPerdidas: 0 });
          const n = (v: number, um: string, varios: string) => `${v} ${v === 1 ? um : varios}`;
          const celulas = (t: number, a: number) => <>{a} <small>({n(t, 'tempo', 'tempos')})</small></>;
          const linha = (l: typeof tot, atual: boolean, datas: boolean) => (
            <tr key={l.nome} className={atual ? 'atual' : ''}>
              <td>{l.nome}{datas && <small>{fmtShort(l.inicio)} a {fmtShort(l.fim)}</small>}</td>
              <td>{celulas(l.previstos, l.aulasPrevistas)}</td>
              <td>{celulas(l.dados, l.aulasDadas)}</td>
              <td>{celulas(l.perdidos, l.aulasPerdidas)}</td>
            </tr>
          );
          return (
            <>
              <h3>Aulas previstas e dadas</h3>
              <table className="tabela-periodos">
                <thead><tr><th>Período</th><th>Previstas</th><th>Dadas</th><th>Sem aulas</th></tr></thead>
                <tbody>{linhas.map((l) => linha(l, hoje >= l.inicio && hoje <= l.fim, true))}</tbody>
                {linhas.length > 1 && <tfoot>{linha(tot, false, false)}</tfoot>}
              </table>
              <p className="small muted">
                Números em aulas, com os tempos entre parênteses. As previstas incluem os dias sem aulas (greves, doença…).
              </p>
            </>
          );
        })()}

        <h3>Tarefas</h3>
        {tarefas.length === 0 && <p className="muted">Sem tarefas.</p>}
        <ul className="task-list">
          {tarefas.map((t) => (
            <li key={t.id} className={t.feita ? 'done' : t.data && t.data < hoje ? 'late' : ''}>
              <label>
                <input type="checkbox" checked={t.feita} onChange={() => mudarTarefa(t.id, (x) => ({ ...x, feita: !x.feita }))} />
                <span>
                  {t.titulo}
                  {t.fim && <small className="muted"> · {fmtLong(t.data!)} a {fmtLong(t.fim)}</small>}
                  {t.descricao && <small className="tarefa-desc">{t.descricao}</small>}
                </span>
              </label>
              {soLeitura ? <small className="muted">{t.data ? fmtLong(t.data) : ''}</small> : <>
              <input type="date" value={t.data ?? ''} onChange={(e) => mudarTarefa(t.id, (x) => ({ ...x, data: e.target.value || undefined }))} aria-label="Data da tarefa" />
              <button className="icon-btn" onClick={() => mudarTarefa(t.id, () => null)} aria-label={`Apagar ${t.titulo}`}><IconTrash /></button>
              </>}
            </li>
          ))}
        </ul>
        {!soLeitura && <form className="task-add" onSubmit={adicionar}>
          <input placeholder="Nova tarefa" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} aria-label="Data" />
          <button className="btn primary" type="submit">Adicionar</button>
        </form>}

        {(() => {
          // Dias sem aulas deste módulo: os que caem depois do fim do módulo anterior e até ao fim deste.
          const i = plano.modulos.indexOf(pm);
          const antes = plano.modulos.slice(0, i).reduce<string>((f, x) => (x.fim && x.fim > f ? x.fim : f), '');
          const fimMod = m.anual ? plano.fim : pm.fim;
          const perdidas = fimMod ? plano.semAulas.filter((x) => x.data > antes && x.data <= fimMod) : [];
          let n = 0;
          const itens = [
            ...pm.sessoes.map((s) => ({ data: s.data, ordem: 0, el: (k: number) => <li key={'a' + s.data} className={s.data <= hoje ? 'past' : ''}><span>Aula {k}</span> <span>{fmtLong(s.data)}</span> <span>{s.tempos} t</span></li> })),
            ...perdidas.map((x) => ({ data: x.data, ordem: 1, el: () => (
              <li key={'p' + x.data + x.motivo} className="perdida" style={{ ['--motivo' as string]: corDoMotivo(x.motivo) }} title={x.conta ? 'Conta como aula' : 'Aula não dada'}>
                <span>{x.motivo}</span> <span>{fmtLong(x.data)}</span> <span>{x.tempos} t</span>
              </li>
            ) })),
          ].sort((a, b) => a.data.localeCompare(b.data) || a.ordem - b.ordem);
          return <>
            <button className="link-btn" onClick={() => setVerAulas((v) => !v)}>
              {verAulas ? 'Esconder' : 'Ver'} as {pm.sessoes.length} aulas{perdidas.length > 0 && ` e ${perdidas.length} sem aulas`}
            </button>
            {verAulas && <ol className="aulas">{itens.map((it) => it.el(it.ordem === 0 ? ++n : 0))}</ol>}
          </>;
        })()}

        {!soLeitura && (
          <footer className="sheet-foot">
            <button className="btn" onClick={onEditar}>Editar disciplina</button>
          </footer>
        )}
      </div>
    </div>
  );
}
