const geminiAdapterModule = import('../../gateway/ai/providers/geminiProviderAdapter.mjs');
const nvidiaAdapterModule = import('../../gateway/ai/providers/nvidiaProviderAdapter.mjs');
const providerTransportModule = import('../../gateway/ai/providers/providerHttpTransport.mjs');
const modelCatalogModule = import('../../shared/ai/modelCatalog.mjs');

async function createProviderExecutors(options = {}) {
  const { models, transport, timeoutMs, outputTokens, getNvidiaModel } = options;
  if (getNvidiaModel !== undefined && typeof getNvidiaModel !== 'function') {
    throw new TypeError('Resolver model NVIDIA tidak valid');
  }
  const [
    { createGeminiProviderAdapter },
    { createNvidiaProviderAdapter },
    { createProviderHttpTransport },
    catalog,
  ] = await Promise.all([
    geminiAdapterModule,
    nvidiaAdapterModule,
    providerTransportModule,
    modelCatalogModule,
  ]);
  const resolvedModels = catalog.resolveAllowedAIModels(models);
  const resolvedTransport = transport ?? createProviderHttpTransport();
  const gemini = {};
  for (const modelId of resolvedModels.gemini) {
    if (catalog.getAIModel(modelId)?.selectable !== true) continue;
    const adapter = createGeminiProviderAdapter({ model: modelId, transport: resolvedTransport, timeoutMs, outputTokens });
    gemini[modelId] = input => adapter.execute(input);
  }
  if (Object.keys(gemini).length < 1) throw new TypeError('Tidak ada model Gemini aktif');

  // Nama model NVIDIA dibaca saat setiap request, supaya perubahan di Settings langsung berlaku.
  const nvidia = {};
  for (const modelId of resolvedModels.nvidia) {
    if (catalog.getAIModel(modelId)?.selectable !== true) continue;
    const adapter = createNvidiaProviderAdapter({
      model: modelId,
      transport: resolvedTransport,
      timeoutMs,
      outputTokens,
      resolveRemoteModel: getNvidiaModel ?? (() => catalog.NVIDIA_DEFAULT_REMOTE_MODEL),
    });
    nvidia[modelId] = input => adapter.execute(input);
  }

  return Object.freeze({
    gemini: Object.freeze(gemini),
    nvidia: Object.freeze(nvidia),
    openai: Object.freeze({}),
  });
}

module.exports = { createProviderExecutors };
