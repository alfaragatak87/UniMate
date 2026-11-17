import { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import PrivacyPolicyBody from './PrivacyPolicyBody';
import { PRIVACY_POLICY_INTRO, PRIVACY_POLICY_TITLE } from '../content/privacyPolicy';
import { acceptPrivacyPolicy } from '../services/privacyConsent';

const END_TOLERANCE_PX = 8;

/*
 * Gerbang persetujuan awal: menutup seluruh aplikasi sampai kebijakan dibaca (digulir sampai akhir),
 * dicentang, dan dikonfirmasi. Tanpa persetujuan aplikasi tetap terkunci; tidak ada jalur lewat.
 */
export default function PrivacyGate() {
  const scrollRef = useRef(null);
  const [reachedEnd, setReachedEnd] = useState(false);
  const [agreed, setAgreed] = useState(false);

  const checkReachedEnd = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight <= END_TOLERANCE_PX) setReachedEnd(true);
  }, []);

  useEffect(() => {
    checkReachedEnd();
    scrollRef.current?.focus();
    window.addEventListener('resize', checkReachedEnd);
    return () => window.removeEventListener('resize', checkReachedEnd);
  }, [checkReachedEnd]);

  const handleConfirm = () => {
    if (!reachedEnd || !agreed) return;
    acceptPrivacyPolicy();
  };

  return (
    <div className="privacy-gate" role="dialog" aria-modal="true" aria-labelledby="privacy-gate-title">
      <div className="privacy-gate-card">
        <div className="privacy-gate-head">
          <ShieldCheck size={28} className="privacy-gate-icon" aria-hidden="true" />
          <div>
            <h1 className="privacy-gate-title" id="privacy-gate-title">{PRIVACY_POLICY_TITLE}</h1>
            <p className="privacy-gate-intro">{PRIVACY_POLICY_INTRO}</p>
          </div>
        </div>

        <div
          className="privacy-scroll"
          ref={scrollRef}
          tabIndex={0}
          role="region"
          aria-label="Isi kebijakan privasi"
          onScroll={checkReachedEnd}
        >
          <PrivacyPolicyBody />
        </div>

        {!reachedEnd && <p className="privacy-hint" role="status">Gulir sampai akhir untuk melanjutkan.</p>}

        <label className={`privacy-check${reachedEnd ? '' : ' is-disabled'}`}>
          <input
            type="checkbox"
            checked={agreed}
            disabled={!reachedEnd}
            onChange={event => setAgreed(event.target.checked)}
          />
          <span>Saya sudah membaca dan menyetujui kebijakan privasi ini, termasuk izin penggunaan AI.</span>
        </label>

        <button type="button" className="btn btn-primary" disabled={!reachedEnd || !agreed} onClick={handleConfirm}>
          Konfirmasi
        </button>
        <p className="privacy-locked">
          Tanpa persetujuan, UniMate tidak dapat dipakai. Tutup aplikasi bila kamu tidak setuju.
        </p>
      </div>
    </div>
  );
}
