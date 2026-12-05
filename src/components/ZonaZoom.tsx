import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Zona que se aproxima e afasta com dois dedos (telemóvel), sem mexer no resto
 * do ecrã: o cabeçalho, os títulos e os separadores ficam do mesmo tamanho.
 * O ponto entre os dedos fica no mesmo sítio. Com zoom, desliza-se para os lados
 * e para baixo. Fora do telemóvel ("ativa" a falso), não faz nada.
 */
export function ZonaZoom({ ativa, max = 3, children }: { ativa: boolean; max?: number; children: ReactNode }) {
  const caixa = useRef<HTMLDivElement>(null);
  const dentro = useRef<HTMLDivElement>(null);
  const zoom = useRef(1);
  const [comZoom, setComZoom] = useState(false);

  useEffect(() => {
    const el = caixa.current;
    const conteudo = dentro.current;
    if (!ativa || !el || !conteudo) return;
    // O que desliza na vertical é o pai com scroll (a página ou a lista).
    const vertical = (): HTMLElement => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const o = getComputedStyle(p).overflowY;
        if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
      }
      return document.scrollingElement as HTMLElement;
    };
    const aplicar = (z: number, fx: number, fy: number) => {
      const z0 = zoom.current;
      if (Math.abs(z - z0) < 0.001) return;
      const v = vertical();
      const r = conteudo.getBoundingClientRect();
      // A largura fica a do ecrã sem zoom; com zoom, o quadro cresce por inteiro e desliza para o lado.
      if (z0 === 1) conteudo.style.width = `${el.clientWidth}px`;
      (conteudo.style as CSSStyleDeclaration & { zoom: string }).zoom = String(z);
      zoom.current = z;
      // O ponto debaixo dos dedos fica no mesmo sítio do ecrã.
      el.scrollLeft += (fx - r.left) * (z / z0 - 1);
      v.scrollTop += (fy - r.top) * (z / z0 - 1);
      setComZoom(z > 1.02);
    };
    const limita = (z: number) => Math.min(Math.max(z, 1), max);

    let g: { d0: number; z0: number } | null = null;
    let safari = false;
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const meio = (t: TouchList) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
    const tInicio = (e: TouchEvent) => { if (e.touches.length === 2) g = { d0: dist(e.touches), z0: zoom.current }; };
    const tMexe = (e: TouchEvent) => {
      if (!g || e.touches.length !== 2) return;
      e.preventDefault();
      if (safari) return;
      const [fx, fy] = meio(e.touches);
      aplicar(limita((g.z0 * dist(e.touches)) / g.d0), fx, fy);
    };
    const tFim = (e: TouchEvent) => { if (e.touches.length < 2) g = null; };
    // iPhone/iPad: a pinça vem em eventos próprios do Safari.
    type Gesto = Event & { scale: number; clientX: number; clientY: number };
    let gs: { z0: number } | null = null;
    const gInicio = (e: Event) => { e.preventDefault(); safari = true; gs = { z0: zoom.current }; };
    const gMuda = (e: Event) => {
      e.preventDefault();
      if (!gs) return;
      const ge = e as Gesto;
      aplicar(limita(gs.z0 * ge.scale), ge.clientX, ge.clientY);
    };
    const gFim = (e: Event) => { e.preventDefault(); gs = null; };

    el.addEventListener('touchstart', tInicio, { passive: true });
    el.addEventListener('touchmove', tMexe, { passive: false });
    el.addEventListener('touchend', tFim);
    el.addEventListener('touchcancel', tFim);
    el.addEventListener('gesturestart', gInicio, { passive: false });
    el.addEventListener('gesturechange', gMuda, { passive: false });
    el.addEventListener('gestureend', gFim, { passive: false });
    return () => {
      el.removeEventListener('touchstart', tInicio);
      el.removeEventListener('touchmove', tMexe);
      el.removeEventListener('touchend', tFim);
      el.removeEventListener('touchcancel', tFim);
      el.removeEventListener('gesturestart', gInicio);
      el.removeEventListener('gesturechange', gMuda);
      el.removeEventListener('gestureend', gFim);
    };
  }, [ativa, max]);

  if (!ativa) return <>{children}</>;
  const repor = () => {
    zoom.current = 1;
    if (dentro.current) {
      (dentro.current.style as CSSStyleDeclaration & { zoom: string }).zoom = '1';
      dentro.current.style.width = '';
    }
    if (caixa.current) caixa.current.scrollLeft = 0;
    setComZoom(false);
  };
  return (
    <div className="zona-zoom" ref={caixa}>
      <div ref={dentro}>{children}</div>
      {comZoom && (
        <div className="zona-zoom-repor">
          <button onClick={repor}>Tamanho normal</button>
        </div>
      )}
    </div>
  );
}
