import { useMemo } from 'react';
import { Check } from 'lucide-react';
import {
  AI_CAPABILITIES,
  AI_PROVIDER_LABELS,
  AI_SELECTION_MODES,
} from '../../../shared/ai/contracts.mjs';
import { AI_DEFAULT_MODEL_ID, getAIModel } from '../../../shared/ai/modelCatalog.mjs';
import { listCompatibleAIModels } from '../../../shared/ai/modelRecommendation.mjs';
import { recommendAutomaticChatModel } from './chatModelState';
import AIUsagePanel from '../AIUsagePanel';

/*
 * Pemilih model khusus chat: daftar langsung terlihat, satu pilihan aktif bertanda centang.
 * "Otomatis" memakai rekomendasi UniMate; memilih model berarti mode manual.
 * Hanya model yang bisa dipakai yang ditampilkan; model "belum aktif" diatur di Pengaturan > AI.
 * Pilihan "Kebutuhan" tidak ditampilkan karena di mode manual modelnya sudah pasti.
 */
export default function ChatModelPicker({ selection, onChange, preferenceStatus, onRefreshUsage, message }) {
  const models = useMemo(
    () => listCompatibleAIModels(AI_CAPABILITIES.CHAT, { message }).filter(model => model.selectable),
    [message],
  );
  const automatic = useMemo(() => recommendAutomaticChatModel(message), [message]);
  const isAutomatic = selection.mode === AI_SELECTION_MODES.AUTOMATIC;
  const automaticLabel = getAIModel(automatic?.modelId)?.label;
  const activeModel = getAIModel(selection.modelId);
  const providerName = AI_PROVIDER_LABELS[activeModel?.provider] ?? 'penyedia AI';

  const chooseAutomatic = () => onChange({ ...selection, mode: AI_SELECTION_MODES.AUTOMATIC, modelId: AI_DEFAULT_MODEL_ID });
  const chooseModel = modelId => onChange({ ...selection, mode: AI_SELECTION_MODES.MANUAL, modelId });

  return (
    <div className="chat-picker">
      <div className="chat-picker-list" role="radiogroup" aria-label="Pilih model">
        <button
          type="button"
          role="radio"
          aria-checked={isAutomatic}
          className={`chat-picker-item${isAutomatic ? ' is-selected' : ''}`}
          onClick={chooseAutomatic}
        >
          <span className="chat-picker-text">
            <strong>Otomatis</strong>
            <small>{automaticLabel ? `UniMate memilih model: ${automaticLabel}` : 'UniMate memilih model yang cocok'}</small>
          </span>
          {isAutomatic && <Check size={16} aria-hidden="true" />}
        </button>

        {models.map(model => {
          const selected = !isAutomatic && selection.modelId === model.modelId;
          return (
            <button
              key={model.modelId}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`chat-picker-item${selected ? ' is-selected' : ''}`}
              onClick={() => chooseModel(model.modelId)}
            >
              <span className="chat-picker-text">
                <strong>{model.label}</strong>
                <small>
                  {AI_PROVIDER_LABELS[model.provider] ?? 'Penyedia lain'}
                  {model.freeTier ? ' · kuota gratis' : ''}
                </small>
              </span>
              {selected && <Check size={16} aria-hidden="true" />}
            </button>
          );
        })}
      </div>


      <div className="chat-picker-foot">
        <AIUsagePanel status={preferenceStatus} compact onRefresh={onRefreshUsage} />
        {selection.freeTierDataConsent === true && (
          <span>
            Pesan dikirim ke {providerName}.{' '}
            <button
              type="button"
              className="chat-picker-link"
              onClick={() => onChange({ ...selection, freeTierDataConsent: false })}
            >
              Cabut persetujuan
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
