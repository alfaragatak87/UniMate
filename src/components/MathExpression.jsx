import { useEffect, useRef, useState } from 'react';
import { getKatexOptions } from './mathRender';

let katexLoader = null;

// KaTeX dan stylenya dimuat sekali dan hanya saat ada rumus pertama, supaya halaman lain tidak ikut memuatnya.
function loadKatex() {
  katexLoader ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')])
    .then(([module]) => module.default ?? module);
  return katexLoader;
}

/*
 * Menggambar satu rumus LaTeX dengan KaTeX. Hasil KaTeX dipasang ke elemen lewat katex.render (bukan HTML mentah
 * dari model). Selama KaTeX belum siap, atau bila rumus tidak valid, teks LaTeX ditampilkan apa adanya.
 */
export default function MathExpression({ tex, display = false }) {
  const targetRef = useRef(null);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let active = true;
    loadKatex().then(katex => {
      if (!active || !targetRef.current) return;
      try {
        katex.render(tex, targetRef.current, getKatexOptions(display));
        setStatus('ready');
      } catch {
        setStatus('failed');
      }
    }).catch(() => {
      if (active) setStatus('failed');
    });
    return () => { active = false; };
  }, [tex, display]);

  const Wrapper = display ? 'div' : 'span';
  const className = display ? 'md-math-block' : 'md-math-inline';

  return (
    <Wrapper className={className}>
      {/* Elemen target dikelola KaTeX, jadi tidak diberi anak React. */}
      <span ref={targetRef} hidden={status !== 'ready'} />
      {status !== 'ready' && <code className="md-math-fallback">{tex}</code>}
    </Wrapper>
  );
}
