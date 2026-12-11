import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Sparkles } from 'lucide-react';
import {
  AI_COMPLEXITY_LEVELS,
  AI_PROVIDER_LABELS,
  AI_SELECTION_MODES,
} from '../../shared/ai/contracts.mjs';
import {
  AI_DEFAULT_MODEL_ID,
  getAIModel,
} from '../../shared/ai/modelCatalog.mjs';
import {
  listCompatibleAIModels,
  recommendAIModel,
} from '../../shared/ai/modelRecommendation.mjs';
import { createDefaultAISelection, isDesktopAIAvailable } from '../services/aiClient';
import { aiPreferenceClient } from '../services/aiPreferenceClient';
import { hasCurrentPrivacyConsent } from '../services/privacyConsent';
import './AIModelSelector.css';

// Nilai khusus di daftar model untuk mode Otomatis (bukan id model).
const AUTOMATIC_OPTION = '__otomatis__';

const COMPLEXITY_OPTIONS = Object.freeze([
  Object.freeze({ value: AI_COMPLEXITY_LEVELS.LIGHT, label: 'Ringan', detail: 'Pertanyaan dan rangkuman singkat' }),
  Object.freeze({ value: AI_COMPLEXITY_LEVELS.MEDIUM, label: 'Sedang', detail: 'Tugas atau analisis lebih detail' }),
  Object.freeze({ value: AI_COMPLEXITY_LEVELS.HEAVY, label: 'Berat', detail: 'Instruksi panjang dan analisis kompleks' }),
]);

// Persetujuan Free Tier awal ikut kebijakan privasi yang sudah disetujui; izin per berkas/dokumen tetap terpisah.
export function useAISelection(initialConsent = hasCurrentPrivacyConsent()) {
  const [selection, setSelection] = useState(() => createDefaultAISelection({
    freeTierDataConsent: initialConsent,
  }));
  const [preferenceStatus, setPreferenceStatus] = useState(null);

  useEffect(() => {
    let active = true;
    void aiPreferenceClient.getStatus().then(status => {
      if (!active) return;
      setPreferenceStatus(status);
      setSelection(current => createDefaultAISelection({
        mode: status.preferences.mode,
        complexity: status.preferences.complexity,
        modelId: status.preferences.modelId,
        freeTierDataConsent: current.freeTierDataConsent,
      }));
    }).catch(() => {
      if (active) setPreferenceStatus(null);
    });
    return () => { active = false; };
  }, []);

  // Muat ulang status kuota lokal (angka hanya berubah saat status dibaca lagi).
  const refreshPreferenceStatus = useCallback(async () => {
    try {
      setPreferenceStatus(await aiPreferenceClient.getStatus());
    } catch {
      // Status lama dipertahankan bila pembacaan gagal.
    }
  }, []);

  return Object.freeze({ selection, setSelection, preferenceStatus, refreshPreferenceStatus });
}

function quotaSummary(status) {
  const quota = status?.quota;
  if (!quota) return 'Status kuota lokal tersedia saat UniMate berjalan melalui Electron.';
  return `Penggunaan lokal hari ini ${quota.locallyObserved.requestsToday}/${quota.limits.requestsPerDay} request. Bukan sisa kuota provider secara real-time.`;
}

export default function AIModelSelector({
  capability,
  input,
  selection,
  onChange,
  preferenceStatus = null,
  compact = false,
  requireConsent = false,
}) {
  const instanceId = useId().replaceAll(':', '');
  const models = useMemo(
    () => listCompatibleAIModels(capability, input),
    [capability, input],
  );
  const recommendation = useMemo(() => {
    try {
      return recommendAIModel({
        capability,
        input,
        mode: selection.mode,
        complexity: selection.mode === AI_SELECTION_MODES.MANUAL ? selection.complexity : null,
        requestedModelId: selection.mode === AI_SELECTION_MODES.MANUAL ? selection.modelId : null,
      });
    } catch {
      return null;
    }
  }, [capability, input, selection.complexity, selection.mode, selection.modelId]);

  useEffect(() => {
    if (
      selection.mode === AI_SELECTION_MODES.AUTOMATIC
      && recommendation
      && (
        selection.complexity !== recommendation.complexity
        || selection.modelId !== recommendation.modelId
      )
    ) {
      onChange({
        ...selection,
        complexity: recommendation.complexity,
        modelId: recommendation.modelId,
      });
    }
  }, [onChange, recommendation, selection]);

  const activeModel = getAIModel(recommendation?.modelId ?? selection.modelId);
  const providerName = AI_PROVIDER_LABELS[activeModel?.provider] ?? 'provider AI';
  const desktopAvailable = isDesktopAIAvailable();
  const quota = preferenceStatus?.quota;
  const quotaWarning = quota !== null && quota !== undefined && (
    quota.locallyObserved.requestsToday >= Math.floor(quota.limits.requestsPerDay * 0.8)
    || quota.locallyObserved.requestsThisMinute >= Math.floor(quota.limits.requestsPerMinute * 0.8)
    || quota.locallyObserved.inputTokensThisMinute >= Math.floor(quota.limits.inputTokensPerMinute * 0.8)
  );

  const update = patch => onChange({ ...selection, ...patch });
  const isAutomatic = selection.mode === AI_SELECTION_MODES.AUTOMATIC;
  const selectableModels = models.filter(model => model.selectable);
  const automaticLabel = recommendation && isAutomatic ? getAIModel(recommendation.modelId)?.label : null;

  // Satu daftar: "Otomatis" atau satu model. Memilih model berarti mode manual.
  const chooseOption = value => {
    if (value === AUTOMATIC_OPTION) {
      update({ mode: AI_SELECTION_MODES.AUTOMATIC, modelId: AI_DEFAULT_MODEL_ID });
      return;
    }
    update({ mode: AI_SELECTION_MODES.MANUAL, modelId: value });
  };

  // Web/PWA tidak bisa mengirim permintaan AI, jadi cukup satu kalimat penjelasan, tanpa kontrol yang tidak berguna.
  if (!desktopAvailable) {
    return (
      <p className="ai-model-selector ai-model-selector--note" role="note">
        <Info size={15} aria-hidden="true" />
        AI hanya tersedia di aplikasi desktop UniMate. Di versi Web/PWA, permintaan AI tidak dapat dikirim.
      </p>
    );
  }

  return (
    <section className={`ai-model-selector${compact ? ' ai-model-selector--compact' : ''}`} aria-label="Pemilihan model AI">
      <div className="ai-model-selector__field">
        <label htmlFor={`ai-model-${instanceId}`}><Sparkles size={14} aria-hidden="true" /> Model AI</label>
        <select
          id={`ai-model-${instanceId}`}
          value={isAutomatic ? AUTOMATIC_OPTION : selection.modelId}
          onChange={event => chooseOption(event.target.value)}
        >
          <option value={AUTOMATIC_OPTION}>
            {automaticLabel ? `Otomatis (${automaticLabel})` : 'Otomatis (disarankan)'}
          </option>
          {selectableModels.map(model => (
            <option key={model.modelId} value={model.modelId}>{model.label}</option>
          ))}
        </select>
      </div>

      <div className="ai-model-selector__reason" role="status">
        <Info size={15} aria-hidden="true" />
        <span>{recommendation?.reason ?? 'Pilih input yang didukung agar UniMate dapat merekomendasikan model.'}</span>
      </div>

      {requireConsent && (
        <label className="ai-model-selector__consent">
          <input
            type="checkbox"
            checked={selection.freeTierDataConsent}
            onChange={event => update({ freeTierDataConsent: event.target.checked })}
          />
          <span>Saya setuju mengirim input ini ke {providerName} untuk permintaan ini.</span>
        </label>
      )}

      {/* Detail jarang dibutuhkan disembunyikan supaya pilihan utama tetap satu kontrol. */}
      <details className="ai-model-selector__more">
        <summary>Detail kuota dan privasi</summary>
        {!isAutomatic && (
          <fieldset className="ai-model-selector__fieldset">
            <legend>Kebutuhan</legend>
            <div className="ai-model-selector__complexity">
              {COMPLEXITY_OPTIONS.map(option => (
                <label key={option.value} className={selection.complexity === option.value ? 'is-active' : ''}>
                  <input
                    type="radio"
                    name={`ai-complexity-${instanceId}`}
                    value={option.value}
                    checked={selection.complexity === option.value}
                    onChange={() => update({ complexity: option.value })}
                  />
                  <span>{option.label}</span>
                  {!compact && <small>{option.detail}</small>}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className={`ai-model-selector__quota${quotaWarning ? ' is-warning' : ''}`}>
          {quotaWarning ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
          <span>{quotaSummary(preferenceStatus)}</span>
        </div>
        <p className="ai-model-selector__privacy">
          Konten dikirim ke {providerName}. Kuota lokal bersifat konservatif dan konten dapat tunduk pada kebijakan penggunaan data {providerName}.
        </p>
      </details>
    </section>
  );
}
