import {
  AI_CAPABILITIES,
  AI_PROVIDER_ERROR_CODES,
  AI_PROVIDERS,
} from '../../../shared/ai/contracts.mjs';
import {
  NVIDIA_DEFAULT_REMOTE_MODEL,
  isValidRemoteModelId,
} from '../../../shared/ai/modelCatalog.mjs';
import {
  ProviderAdapterError,
  assertExecutionInput,
  classifyHttpError,
  createProviderPrompt,
  normalizeAdapterError,
  normalizeProviderConfig,
  resolveCapabilityResult,
  STRUCTURED_TEMPERATURE,
} from './providerAdapterSupport.mjs';

/*
 * Adapter NVIDIA NIM (API kompatibel OpenAI).
 * Dokumentasi: https://docs.api.nvidia.com/nim/reference/llm-apis
 * - stream bawaan API adalah true, jadi dikirim false secara eksplisit.
 * - Tidak ada response_format terdokumentasi: JSON dijaga lewat instruksi, lalu di-parse dan
 *   divalidasi schema yang sama dengan provider lain.
 * - Model penalaran bisa menyisipkan blok <think> atau pagar kode; keduanya dibuang sebelum parse.
 */
export const NVIDIA_API_BASE_URL = 'https://integrate.api.nvidia.com/v1';

const MAX_LISTED_MODELS = 500;
const LISTED_MODEL_PATTERN = /^[\x21-\x7e]{1,128}$/u;

function invalidResponse() {
  return new ProviderAdapterError(AI_PROVIDER_ERROR_CODES.INVALID_RESPONSE);
}

function invalidRequest() {
  return new ProviderAdapterError(AI_PROVIDER_ERROR_CODES.INVALID_REQUEST);
}

function stripWrapping(text, isPlainText) {
  let value = text.replace(/<think>[\s\S]*?<\/think>/giu, '').trim();
  if (isPlainText) return value;
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/iu.exec(value);
  if (fenced) value = fenced[1].trim();
  return value;
}

function extractMessageText(body, prompt) {
  const choice = Array.isArray(body?.choices) ? body.choices[0] : undefined;
  if (choice?.finish_reason !== 'stop' || typeof choice?.message?.content !== 'string') {
    throw invalidResponse();
  }
  const text = stripWrapping(choice.message.content, prompt.responseFormat === 'text');
  if (text.length === 0) throw invalidResponse();
  return text;
}

function resolveModel(resolveRemoteModel) {
  let value;
  try {
    value = resolveRemoteModel();
  } catch {
    throw invalidRequest();
  }
  if (!isValidRemoteModelId(value)) throw invalidRequest();
  return value;
}

function authHeaders(credential) {
  return {
    Authorization: `Bearer ${credential}`,
    Accept: 'application/json',
  };
}

export function createNvidiaProviderAdapter(options = {}) {
  const { resolveRemoteModel = () => NVIDIA_DEFAULT_REMOTE_MODEL, ...providerOptions } = options;
  if (typeof resolveRemoteModel !== 'function') throw new TypeError('Resolver model NVIDIA tidak valid');
  const config = normalizeProviderConfig(providerOptions);

  return Object.freeze({
    provider: AI_PROVIDERS.NVIDIA,

    async execute(input) {
      try {
        assertExecutionInput(input);
        const { request } = input;
        if (
          request.selection.provider !== AI_PROVIDERS.NVIDIA
          || request.selection.modelId !== config.model
          || request.capability === AI_CAPABILITIES.DOCUMENT_SCAN
        ) {
          throw invalidRequest();
        }
        const remoteModel = resolveModel(resolveRemoteModel);
        const prompt = createProviderPrompt(request);
        if (prompt.file) throw invalidRequest();

        const response = await config.transport.send({
          url: `${NVIDIA_API_BASE_URL}/chat/completions`,
          method: 'POST',
          timeoutMs: config.timeoutMs,
          signal: input.signal,
          headers: { ...authHeaders(input.credential), 'Content-Type': 'application/json' },
          body: {
            model: remoteModel,
            messages: [
              { role: 'system', content: prompt.instructions },
              ...(prompt.history ?? []).map(entry => ({ role: entry.role, content: entry.content })),
              { role: 'user', content: prompt.userText },
            ],
            max_tokens: config.outputTokens[request.capability],
            temperature: prompt.temperature ?? STRUCTURED_TEMPERATURE,
            stream: false,
            chat_template_kwargs: { enable_thinking: false },
          },
        });
        if (!response.ok) throw new ProviderAdapterError(classifyHttpError(response.status, response.body));
        const result = resolveCapabilityResult(request, prompt, extractMessageText(response.body, prompt));
        return Object.freeze({ provider: AI_PROVIDERS.NVIDIA, modelId: config.model, result });
      } catch (error) {
        throw normalizeAdapterError(error);
      }
    },
  });
}

/*
 * Daftar model untuk "Test koneksi" di Settings. Hanya dipanggil atas tindakan pengguna.
 * Bentuk jawaban GET /v1/models tidak tercantum di halaman dokumentasi yang dibaca; parser ini
 * mengikuti bentuk OpenAI ({ data: [{ id }] }) dan mengabaikan entri yang tidak dikenal.
 */
export async function listNvidiaModels(options = {}) {
  const { transport, credential, timeoutMs = 15_000, signal } = options;
  try {
    if (typeof transport?.send !== 'function' || typeof credential !== 'string' || credential.length < 8) {
      throw invalidRequest();
    }
    const response = await transport.send({
      url: `${NVIDIA_API_BASE_URL}/models`,
      method: 'GET',
      timeoutMs,
      signal,
      headers: authHeaders(credential),
    });
    if (!response.ok) throw new ProviderAdapterError(classifyHttpError(response.status, response.body));
    if (!Array.isArray(response.body?.data)) throw invalidResponse();
    const ids = new Set();
    for (const entry of response.body.data) {
      if (typeof entry?.id === 'string' && LISTED_MODEL_PATTERN.test(entry.id)) ids.add(entry.id);
    }
    return Object.freeze([...ids].sort((left, right) => left.localeCompare(right)).slice(0, MAX_LISTED_MODELS));
  } catch (error) {
    throw normalizeAdapterError(error);
  }
}
