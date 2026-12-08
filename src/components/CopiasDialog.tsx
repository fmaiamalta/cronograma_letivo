import { useEffect, useState } from 'react';
import { lerCopias, resumoCopia } from '../lib/copias';
import { fmtLong } from '../lib/dates';
import { lerHistorico, lerVersao } from '../lib/nuvem';
import type { Estado } from '../lib/types';

const quandoTexto = (iso: string) => {
  const d = new Date(iso);
  const dia = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return `${fmtLong(dia)}, ${d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}`;
};

function guardarFicheiro(e: Estado, quando: string) {
  const blob = new Blob([JSON.stringify(e, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `cronograma-copia-${quando.slice(0, 16).replace(/[T:]/g, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const confirmar = () => confirm('Substituir os dados atuais por esta versão? (Os atuais ficam guardados como cópia neste aparelho.)');

/** Versões anteriores: as da conta (histórico no servidor) e as cópias deste aparelho. */
export function CopiasDialog({ comConta, onFechar, onRepor }: { comConta: boolean; onFechar: () => void; onRepor: (e: Estado) => void }) {
  const [copias] = useState(lerCopias);
  const [versoes, setVersoes] = useState<{ id: number; guardado: string }[] | null>(null);
  const [erro, setErro] = useState('');
  const [vista, setVista] = useState<{ id: number; estado: Estado } | null>(null);
  const [aCarregar, setACarregar] = useState<number | null>(null);

  useEffect(() => {
    if (!comConta) return;
    lerHistorico().then(setVersoes).catch((e: Error) => setErro(e.message));
  }, [comConta]);

  const ver = async (id: number) => {
    setACarregar(id);
    try {
      const e = await lerVersao(id);
      if (e) setVista({ id, estado: e });
    } catch (err) {
      setErro((err as Error).message);
    } finally {
      setACarregar(null);
    }
  };

  return (
    <div className="sheet-backdrop center" onClick={onFechar}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Cópias e versões anteriores" onClick={(e) => e.stopPropagation()}>
        <h2>Cópias e versões anteriores</h2>

        {comConta && (
          <>
            <h3>Na conta</h3>
            <p className="muted small">Guardadas pelo servidor antes de cada gravação (uma por hora e sempre que desaparecem disciplinas). Servem em qualquer aparelho.</p>
            {erro ? <p className="warn">{/relation|does not exist|schema cache/i.test(erro) ? 'O histórico ainda não está ativo nesta conta.' : erro}</p>
              : versoes === null ? <p className="muted">A carregar…</p>
              : versoes.length === 0 ? <p className="muted">Ainda não há versões anteriores. A primeira fica guardada na próxima alteração.</p>
              : (
                <ul className="copias">
                  {versoes.map((v) => (
                    <li key={v.id}>
                      <div>
                        <strong>{quandoTexto(v.guardado)}</strong>
                        {vista?.id === v.id && <small>{resumoCopia(vista.estado)}</small>}
                      </div>
                      {vista?.id === v.id ? (
                        <>
                          <button className="btn" onClick={() => guardarFicheiro(vista.estado, v.guardado)}>Ficheiro</button>
                          <button className="btn primary" onClick={() => confirmar() && onRepor(vista.estado)}>Repor</button>
                        </>
                      ) : (
                        <button className="btn" disabled={aCarregar === v.id} onClick={() => ver(v.id)}>{aCarregar === v.id ? 'A abrir…' : 'Ver'}</button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
          </>
        )}

        <h3>Neste aparelho</h3>
        <p className="muted small">Guardadas antes de os dados serem trocados (pela conta, por um exemplo ou por um ficheiro) e uma vez por dia.</p>
        {copias.length === 0 ? (
          <p className="muted">Ainda não há cópias.</p>
        ) : (
          <ul className="copias">
            {copias.map((c) => (
              <li key={c.quando}>
                <div>
                  <strong>{quandoTexto(c.quando)}</strong>
                  <small>{c.motivo} · {resumoCopia(c.estado)}</small>
                </div>
                <button className="btn" onClick={() => guardarFicheiro(c.estado, c.quando)}>Ficheiro</button>
                <button className="btn primary" onClick={() => confirmar() && onRepor(c.estado)}>Repor</button>
              </li>
            ))}
          </ul>
        )}
        <div className="row end"><button className="btn" onClick={onFechar}>Fechar</button></div>
      </div>
    </div>
  );
}
