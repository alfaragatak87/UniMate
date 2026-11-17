import test from 'node:test';
import assert from 'node:assert/strict';

import { AI_SELECTION_MODES } from '../shared/ai/contracts.mjs';
import { AI_DEFAULT_MODEL_ID, NVIDIA_CHAT_MODEL_ID } from '../shared/ai/modelCatalog.mjs';
import { createDefaultAISelection } from '../src/services/aiClient.js';
import {
  recommendAutomaticChatModel,
  resolveActiveChatModel,
} from '../src/components/aichat/chatModelState.js';

// Data sintetis: hanya pesan pendek dan pilihan model, tanpa jaringan.
test('mode otomatis memakai rekomendasi UniMate untuk pesan pendek', () => {
  const selection = createDefaultAISelection();
  const { recommendation, model } = resolveActiveChatModel(selection, 'Halo');

  assert.equal(selection.mode, AI_SELECTION_MODES.AUTOMATIC);
  assert.notEqual(recommendation, null);
  assert.equal(model?.modelId, recommendation.modelId);
  assert.equal(model?.modelId, AI_DEFAULT_MODEL_ID);
});

test('mode manual memakai model NVIDIA yang dipilih pengguna', () => {
  const selection = createDefaultAISelection({
    mode: AI_SELECTION_MODES.MANUAL,
    modelId: NVIDIA_CHAT_MODEL_ID,
  });
  const { model } = resolveActiveChatModel(selection, 'Halo');

  assert.equal(model?.modelId, NVIDIA_CHAT_MODEL_ID);
});

test('model tidak dikenal tidak melempar galat dan menghasilkan model kosong', () => {
  const selection = createDefaultAISelection({
    mode: AI_SELECTION_MODES.MANUAL,
    modelId: 'model-yang-tidak-ada',
  });
  const result = resolveActiveChatModel(selection, 'Halo');

  assert.equal(result.recommendation, null);
  assert.equal(result.model, null);
});

test('rekomendasi otomatis aman untuk pesan kosong dan tidak mengubah masukan', () => {
  assert.doesNotThrow(() => recommendAutomaticChatModel(''));
  const selection = Object.freeze(createDefaultAISelection());
  assert.doesNotThrow(() => resolveActiveChatModel(selection, ''));
});
