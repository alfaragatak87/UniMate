import { buildUsageMeters } from '../services/aiUsageMeters';
import './ai-usage.css';

const TONE_LABELS = Object.freeze({ warn: 'hampir penuh', full: 'penuh' });

/*
 * Meter pemakaian AI dari status kuota lokal. compact = versi ringkas untuk popover (hanya reset harian yang
 * ditampilkan). onRefresh (opsional) memuat ulang status karena angka hanya berubah saat status dibaca lagi.
 */
export default function AIUsagePanel({ status, compact = false, onRefresh = null }) {
  const meters = buildUsageMeters(status?.quota);

  if (meters.length === 0) {
    return (
      <p className="ai-usage-note">Kuota lokal terlihat saat UniMate berjalan di aplikasi desktop.</p>
    );
  }

  return (
    <div className={`ai-usage${compact ? ' ai-usage--compact' : ''}`}>
      <div className="ai-usage-head">
        <h4 className="ai-usage-title">Pemakaian AI</h4>
        {onRefresh && (
          <button type="button" className="ai-usage-refresh" onClick={onRefresh}>Segarkan</button>
        )}
      </div>

      {meters.map(meter => (
        <div key={meter.id} className={`ai-usage-meter is-${meter.tone}`}>
          <div className="ai-usage-row">
            <span>
              {meter.label}
              {TONE_LABELS[meter.tone] && <span className="ai-usage-state"> · {TONE_LABELS[meter.tone]}</span>}
            </span>
            <span className="ai-usage-value">{meter.valueText}</span>
          </div>
          <div
            className="ai-usage-track"
            role="progressbar"
            aria-label={meter.label}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={meter.percent}
            aria-valuetext={`${meter.valueText}, ${meter.percent} persen`}
          >
            <span className="ai-usage-fill" style={{ width: `${meter.percent}%` }} />
          </div>
          {(!compact || meter.compactReset) && <span className="ai-usage-reset">{meter.resetText}</span>}
        </div>
      ))}

      <p className="ai-usage-note">
        Hitungan lokal dari permintaan lewat UniMate, bukan sisa kuota resmi penyedia.
      </p>
    </div>
  );
}
