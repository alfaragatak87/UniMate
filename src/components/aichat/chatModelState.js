import { AI_CAPABILITIES, AI_SELECTION_MODES } from '../../../shared/ai/contracts.mjs';
import { getAIModel } from '../../../shared/ai/modelCatalog.mjs';
import { recommendAIModel } from '../../../shared/ai/modelRecommendation.mjs';

/*
 * Menentukan model yang benar-benar dipakai untuk chat dari pilihan pengguna dan isi pesan.
 * Mode otomatis mengikuti rekomendasi UniMate; mode manual memakai model yang dipilih.
 * Murni (tanpa efek samping) agar mudah dites.
 */
export function resolveActiveChatModel(selection, message = '') {
  const isManual = selection.mode === AI_SELECTION_MODES.MANUAL;
  let recommendation = null;
  try {
    recommendation = recommendAIModel({
      capability: AI_CAPABILITIES.CHAT,
      input: { message },
      mode: selection.mode,
      complexity: isManual ? selection.complexity : null,
      requestedModelId: isManual ? selection.modelId : null,
    });
  } catch {
    recommendation = null;
  }
  return Object.freeze({
    recommendation,
    model: getAIModel(recommendation?.modelId ?? selection.modelId) ?? null,
  });
}

export function recommendAutomaticChatModel(message = '') {
  try {
    return recommendAIModel({
      capability: AI_CAPABILITIES.CHAT,
      input: { message },
      mode: AI_SELECTION_MODES.AUTOMATIC,
    });
  } catch {
    return null;
  }
}
