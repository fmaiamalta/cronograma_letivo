import { useState } from 'react';
import { lerCopias, resumoCopia } from '../lib/copias';
import { fmtLong } from '../lib/dates';
import type { Estado } from '../lib/types';

/** Cópias guardadas neste aparelho: repor uma ou guardá-la em ficheiro. */
export function CopiasDialog({ onFechar, onRepor }: { onFechar: () => void; onRepor: (e: Estado) => void }) {
  const [copias] = useState(lerCopias);
  const guardar = (e: Estado, quando: string) => {
    const blob = new Blob([JSON.stringify(e, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cronograma-copia-${quando.slice(0, 16).replace(/[T:]/g, '-')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="sheet-backdrop center" onClick={onFechar}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Cópias deste aparelho" onClick={(e) => e.stopPropagation()}>
        <h2>Cópias deste aparelho</h2>
        <p className="muted">Guardadas antes de os dados serem trocados (pela conta, por um exemplo ou por um ficheiro) e uma vez por dia. Ficam só neste aparelho.</p>
        {copias.length === 0 ? (
          <p>Ainda não há cópias.</p>
        ) : (
          <ul className="copias">
            {copias.map((c) => {
              const d = new Date(c.quando);
              return (
                <li key={c.quando}>
                  <div>
                    <strong>{fmtLong(c.quando.slice(0, 10))}, {d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}</strong>
                    <small>{c.motivo} · {resumoCopia(c.estado)}</small>
                  </div>
                  <button className="btn" onClick={() => guardar(c.estado, c.quando)}>Ficheiro</button>
                  <button className="btn primary" onClick={() => confirm('Substituir os dados atuais por esta cópia? (Os atuais ficam também guardados como cópia.)') && onRepor(c.estado)}>Repor</button>
                </li>
              );
            })}
          </ul>
        )}
        <div className="row end"><button className="btn" onClick={onFechar}>Fechar</button></div>
      </div>
    </div>
  );
}
