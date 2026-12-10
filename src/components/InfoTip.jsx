import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpCircle } from 'lucide-react';
import './infoTip.css';

/*
 * Tanda tanya kecil yang menyimpan penjelasan panjang, supaya layar tidak penuh teks.
 * Laptop: muncul saat diarahkan atau difokuskan keyboard. HP: muncul saat diketuk, tertutup saat ketuk di luar/Esc.
 * Input: label (nama singkat untuk pembaca layar), children (isi penjelasan).
 * Penjelasan dirender ke document.body (portal) karena kartu induk bisa memakai transform/filter yang membuat
 * posisi fixed ikut terkunci ke kartu dan terpotong.
 */
const GAP = 8;
const EDGE = 12;
const MAX_WIDTH = 280;

export default function InfoTip({ label, children }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const tipRef = useRef(null);
  const id = useId();
  // Hover hanya untuk perangkat dengan mouse; fokus membuka hanya bila lewat keyboard (bukan ketukan),
  // supaya ketukan di HP tidak membuka lalu langsung menutup lagi.
  const canHover = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover)').matches;
  const pointerDown = useRef(false);

  // Posisi melayang (fixed) di bawah tombol, dijepit agar tidak keluar layar.
  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const width = Math.min(MAX_WIDTH, window.innerWidth - EDGE * 2);
    const left = Math.min(Math.max(EDGE, r.left + r.width / 2 - width / 2), window.innerWidth - width - EDGE);
    const tipHeight = tipRef.current?.offsetHeight ?? 0;
    const below = r.bottom + GAP;
    const top = below + tipHeight > window.innerHeight - EDGE ? Math.max(EDGE, r.top - GAP - tipHeight) : below;
    setPos({ left, top, width });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!btnRef.current?.contains(e.target) && !tipRef.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); btnRef.current?.focus(); } };
    const hide = () => setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [open]);

  return (
    <span className="infotip" onMouseEnter={() => canHover && setOpen(true)} onMouseLeave={() => canHover && setOpen(false)}>
      <button
        ref={btnRef}
        type="button"
        className="infotip-btn"
        aria-label={`Info: ${label}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onPointerDown={() => { pointerDown.current = true; }}
        onClick={() => { pointerDown.current = false; setOpen(v => (canHover ? true : !v)); }}
        onFocus={() => { if (!pointerDown.current) setOpen(true); }}
        onBlur={() => setOpen(false)}
      >
        <HelpCircle size={16} aria-hidden="true" />
      </button>
      {open && createPortal(
        <span
          ref={tipRef}
          id={id}
          role="tooltip"
          className="infotip-pop"
          style={pos ? { left: pos.left, top: pos.top, width: pos.width } : { visibility: 'hidden' }}
        >
          {children}
        </span>,
        document.body
      )}
    </span>
  );
}
