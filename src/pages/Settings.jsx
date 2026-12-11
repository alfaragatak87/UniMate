import { useEffect, useState } from 'react';
import { useAppContext } from '../context/AppContext';
import { Sparkles, SlidersHorizontal, Save, Database, GitBranch, Sun, ShieldCheck, Bell } from 'lucide-react';
import toast from 'react-hot-toast';
import DataBackup from '../components/DataBackup';
import ReminderSettings from '../components/ReminderSettings';
import InfoTip from '../components/InfoTip';
import InstallAppCard from '../components/InstallAppCard';
import AIUsagePanel from '../components/AIUsagePanel';
import ConfirmDialog from '../components/ConfirmDialog';
import PrivacyPolicyBody from '../components/PrivacyPolicyBody';
import { PRIVACY_POLICY_TITLE } from '../content/privacyPolicy';
import { readPrivacyConsent, revokePrivacyConsent } from '../services/privacyConsent';
import { credentialClient } from '../services/credentialClient';
import {
  aiBudgetClient,
  formatAIBudgetMicrousd,
  parseAIBudgetUsdInput,
} from '../services/budgetClient';
import { aiRuntimeStatusClient } from '../services/aiRuntimeStatusClient';
import {
  AI_RUNTIME_READ_STATES,
  getAIRuntimeStatusDisplay,
} from '../services/aiRuntimeStatusDisplay';
import { aiPreferenceClient } from '../services/aiPreferenceClient';
import { AI_DEFAULT_PREFERENCES } from '../../shared/ai/preferenceTransportContracts.mjs';
import { getAIModel, listAIModels } from '../../shared/ai/modelCatalog.mjs';
import { aiProviderSettingsClient } from '../services/aiProviderSettingsClient';
import { isDesktopAIAvailable } from '../services/aiClient';
import {
  detectCredentialProvider,
  normalizeCredentialInput,
} from '../../shared/credentials/providerDetection.mjs';
import './settings.css';

const CREDENTIAL_PROVIDERS = Object.freeze([
  Object.freeze({ id: 'nvidia', label: 'NVIDIA NIM', inactive: false }),
  Object.freeze({ id: 'gemini', label: 'Gemini', inactive: false }),
  Object.freeze({ id: 'openai', label: 'OpenAI', inactive: true }),
]);

// Status kunci tanpa pernah menampilkan nilainya.
const CREDENTIAL_STATE_LABELS = Object.freeze({
  configured: 'Terisi',
  missing: 'Kosong',
  corrupt: 'Gagal (penyimpanan rusak)',
  unavailable: 'Gagal (SafeStorage tidak tersedia)',
});

function credentialStateLabel(state) {
  return CREDENTIAL_STATE_LABELS[state] ?? 'Tidak tersedia';
}

function credentialStateTone(state) {
  if (state === 'configured') return ' settings-badge--ok';
  if (state === 'corrupt' || state === 'unavailable') return ' settings-badge--bad';
  return '';
}

function providerLabel(id) {
  return CREDENTIAL_PROVIDERS.find(provider => provider.id === id)?.label ?? 'Provider';
}

function NvidiaModelSettings({ service, credentialConfigured }) {
  const [status, setStatus] = useState(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    let active = true;
    if (!service.isAvailable()) return undefined;
    service.getStatus().then(value => {
      if (!active) return;
      setStatus(value);
      setDraft(value.nvidiaModel);
    }).catch(() => {
      if (active) setStatus(null);
    });
    return () => { active = false; };
  }, [service]);

  const saveModel = async (value = draft) => {
    setSaving(true);
    try {
      const next = await service.updateNvidiaModel(value);
      setStatus(next);
      setDraft(next.nvidiaModel);
      toast.success('ID model NVIDIA disimpan.');
    } catch (error) {
      toast.error(error?.message || 'ID model NVIDIA tidak dapat disimpan.');
    } finally {
      setSaving(false);
    }
  };

  // Satu-satunya pemanggilan jaringan di bagian ini, dan hanya terjadi saat tombol diklik.
  const runConnectionTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const models = await service.testConnection('nvidia');
      setTestResult({ ok: true, models });
    } catch (error) {
      setTestResult({ ok: false, message: error?.message || 'Test koneksi gagal.' });
    } finally {
      setTesting(false);
    }
  };

  if (!service.isAvailable()) return null;
  const draftChanged = status !== null && draft.trim() !== status.nvidiaModel;

  return (
    <div className="settings-subsection">
      <div className="settings-title-row">
        <h4 className="settings-card-title">Model NVIDIA</h4>
        <InfoTip label="Model NVIDIA">
          Ganti hanya bila kamu tahu ID model yang ingin dipakai. Bawaan: {status?.defaultNvidiaModel ?? '-'}
        </InfoTip>
      </div>
      {status?.storage === 'corrupt' && <p className="settings-hint settings-hint--danger">File pengaturan rusak, memakai bawaan.</p>}
      <label className="form-group" style={{ margin: '0.75rem 0 0' }}>
        <span className="settings-field-label">ID model NVIDIA yang dipakai</span>
        <input
          type="text"
          className="form-input"
          spellCheck={false}
          autoComplete="off"
          value={draft}
          placeholder={status?.defaultNvidiaModel ?? 'nvidia/nama-model'}
          onChange={event => setDraft(event.target.value)}
          disabled={saving || status === null}
        />
      </label>
      <div className="settings-actions">
        <button className="btn btn-primary" disabled={saving || !draftChanged} onClick={() => saveModel()}>
          {saving ? 'Menyimpan...' : 'Simpan ID model'}
        </button>
        <button className="btn btn-outline" disabled={testing} onClick={runConnectionTest}>
          {testing ? 'Menguji...' : 'Test koneksi'}
        </button>
      </div>
      {!credentialConfigured && (
        <p className="settings-hint">
          Kunci NVIDIA di SafeStorage masih kosong. Saat development, Test koneksi memakai NVIDIA_API_KEY dari .env bila ada.
        </p>
      )}
      {testResult?.ok === false && (
        <p role="alert" className="settings-hint settings-hint--danger">
          {testResult.message}
        </p>
      )}
      {testResult?.ok === true && (
        <div>
          <p className="settings-hint">
            Koneksi berhasil. {testResult.models.length} model tersedia untuk kunci ini.
            {status && !testResult.models.includes(status.nvidiaModel)
              ? ' ID model yang sedang dipakai tidak ada di daftar.'
              : ''}
          </p>
          <ul className="settings-models">
            {testResult.models.map(modelId => (
              <li key={modelId}>
                <code>{modelId}</code>
                <button
                  className="btn btn-outline"
                  style={{ flexShrink: 0, padding: '0.25rem 0.6rem', fontSize: '0.8rem' }}
                  disabled={saving || modelId === status?.nvidiaModel}
                  onClick={() => saveModel(modelId)}
                >
                  {modelId === status?.nvidiaModel ? 'Dipakai' : 'Pakai'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const AI_PREFERENCE_MODELS = listAIModels({ capability: 'chat' });

export function CredentialSettingsSection({
  client = credentialClient,
  budgetService = aiBudgetClient,
  runtimeService = aiRuntimeStatusClient,
  preferenceService = aiPreferenceClient,
  providerSettingsService = aiProviderSettingsClient,
  desktopAIAvailable = isDesktopAIAvailable(),
}) {
  const [credentialStatus, setCredentialStatus] = useState(null);
  const [budgetStatus, setBudgetStatus] = useState(null);
  const [runtimeStatus, setRuntimeStatus] = useState(null);
  const [runtimeReadState, setRuntimeReadState] = useState(AI_RUNTIME_READ_STATES.LOADING);
  const [preferenceStatus, setPreferenceStatus] = useState(null);
  const [preferenceDraft, setPreferenceDraft] = useState(AI_DEFAULT_PREFERENCES);
  // Satu kolom kunci untuk semua penyedia; penyedia dikenali dari awalan kunci.
  const [keyDraft, setKeyDraft] = useState('');
  const [manualProvider, setManualProvider] = useState('nvidia');
  const [budgetDraft, setBudgetDraft] = useState({ daily: '', monthly: '' });
  const [pendingProvider, setPendingProvider] = useState(null);
  const [budgetPending, setBudgetPending] = useState(false);
  const [preferencePending, setPreferencePending] = useState(false);
  const credentialMutationsAvailable = client.canMutate();
  const budgetMutationsAvailable = budgetService.canMutate();

  const clearDraft = () => {
    setKeyDraft('');
  };

  const detectedProvider = detectCredentialProvider(keyDraft);
  const targetProviderId = detectedProvider ?? manualProvider;
  const targetProvider = CREDENTIAL_PROVIDERS.find(provider => provider.id === targetProviderId);
  const keyEntered = normalizeCredentialInput(keyDraft).length > 0;

  const loadCredentialStatus = async () => {
    try {
      setCredentialStatus(await client.getStatus());
    } catch {
      setCredentialStatus(null);
    }
  };

  const loadBudgetStatus = async () => {
    try {
      setBudgetStatus(await budgetService.getStatus());
    } catch {
      setBudgetStatus(null);
    }
  };

  const loadPreferenceStatus = async () => {
    try {
      const status = await preferenceService.getStatus();
      setPreferenceStatus(status);
      setPreferenceDraft(status.preferences);
    } catch {
      setPreferenceStatus(null);
    }
  };

  // Hanya memuat ulang angka pemakaian; pilihan preferensi yang belum disimpan tidak ikut tertimpa.
  const refreshUsage = async () => {
    try {
      setPreferenceStatus(await preferenceService.getStatus());
    } catch {
      // Status lama dipertahankan bila pembacaan gagal.
    }
  };

  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      client.getStatus(),
      budgetService.getStatus(),
      runtimeService.getStatus(),
      preferenceService.getStatus(),
    ]).then(([credentialResult, budgetResult, runtimeResult, preferenceResult]) => {
      if (!active) return;
      setCredentialStatus(credentialResult.status === 'fulfilled' ? credentialResult.value : null);
      setBudgetStatus(budgetResult.status === 'fulfilled' ? budgetResult.value : null);
      setRuntimeStatus(runtimeResult.status === 'fulfilled' ? runtimeResult.value : null);
      setRuntimeReadState(runtimeResult.status === 'fulfilled'
        ? AI_RUNTIME_READ_STATES.READY
        : AI_RUNTIME_READ_STATES.UNREADABLE);
      const nextPreferenceStatus = preferenceResult.status === 'fulfilled' ? preferenceResult.value : null;
      setPreferenceStatus(nextPreferenceStatus);
      if (nextPreferenceStatus) setPreferenceDraft(nextPreferenceStatus.preferences);
    });
    return () => { active = false; };
  }, [budgetService, client, preferenceService, runtimeService]);

  const submitCredential = async () => {
    const provider = targetProviderId;
    const value = normalizeCredentialInput(keyDraft);
    if (targetProvider?.inactive || !client.canMutate(provider) || value.length === 0) return;
    const configured = credentialStatus?.providers?.[provider] === 'configured';
    setPendingProvider(provider);
    try {
      await client.configure(
        provider,
        configured ? client.configurationModes.REPLACE : client.configurationModes.CREATE,
        value,
      );
      toast.success(`Kunci ${providerLabel(provider)} berhasil diproses.`);
      await loadCredentialStatus();
    } catch {
      toast.error('Credential tidak dapat diproses. Tidak ada nilai yang ditampilkan kembali.');
    } finally {
      clearDraft();
      setPendingProvider(null);
    }
  };

  const removeCredential = async (provider) => {
    if (!client.canMutate(provider)) return;
    setPendingProvider(provider);
    try {
      await client.remove(provider);
      toast.success(`Kunci ${providerLabel(provider)} berhasil dihapus.`);
      await loadCredentialStatus();
    } catch {
      toast.error('Credential tidak dapat dihapus.');
    } finally {
      clearDraft();
      setPendingProvider(null);
    }
  };

  const submitBudget = async () => {
    if (!budgetMutationsAvailable) return;
    const dailyLimitMicrousd = parseAIBudgetUsdInput(budgetDraft.daily);
    const monthlyLimitMicrousd = parseAIBudgetUsdInput(budgetDraft.monthly);
    if (
      dailyLimitMicrousd === null
      || monthlyLimitMicrousd === null
      || dailyLimitMicrousd > monthlyLimitMicrousd
    ) {
      toast.error('Batas anggaran tidak valid. Batas harian harus positif dan tidak melebihi batas bulanan.');
      return;
    }
    setBudgetPending(true);
    try {
      const result = await budgetService.configure({
        consentVersion: 1,
        dailyLimitMicrousd,
        monthlyLimitMicrousd,
      });
      if (result.changed) toast.success('Batas estimasi biaya AI berhasil diproses.');
      else toast('Perubahan batas estimasi biaya AI dibatalkan.');
      await loadBudgetStatus();
    } catch {
      toast.error('Batas estimasi biaya AI tidak dapat diproses.');
    } finally {
      setBudgetPending(false);
    }
  };

  const submitPreferences = async () => {
    setPreferencePending(true);
    try {
      await preferenceService.update(preferenceDraft);
      toast.success('Preferensi model AI berhasil disimpan.');
      await loadPreferenceStatus();
    } catch {
      toast.error('Preferensi AI tidak dapat disimpan. File rusak tidak akan ditimpa otomatis.');
    } finally {
      setPreferencePending(false);
    }
  };

  const runtimeDisplay = getAIRuntimeStatusDisplay(runtimeStatus, runtimeReadState);
  const gatewayState = runtimeDisplay.gateway;
  const productionState = runtimeDisplay.production;
  const availableModels = runtimeStatus?.models?.available
    ?.map(modelId => getAIModel(modelId)?.label ?? modelId)
    .join(', ') || 'tidak tersedia';
  const partialModels = runtimeStatus?.models?.partiallyVerified
    ?.map(modelId => getAIModel(modelId)?.label ?? modelId)
    .join(', ') || 'tidak ada';
  const nvidiaConfigured = credentialStatus?.providers?.nvidia === 'configured';
  const budgetReady = Boolean(budgetStatus?.configured);

  return (
    <>
      {!desktopAIAvailable && (
        <p role="note" className="settings-notice">
          Fitur AI hanya ada di aplikasi desktop.{' '}
          <InfoTip label="AI di versi web">
            AI Chat, AI Scanner online, dan pengaturan kunci butuh aplikasi desktop UniMate, karena kunci disimpan dan dipakai oleh backend Electron. Fitur lain tetap berjalan normal.
          </InfoTip>
        </p>
      )}

      <section className="settings-card" aria-labelledby="settings-key-title">
        <div className="settings-card-head">
          <div>
            <div className="settings-title-row">
              <h3 className="settings-card-title" id="settings-key-title">API key</h3>
              <InfoTip label="API key">
                Tempel satu kunci saja. UniMate mengenali penyedianya dari awalan kunci tanpa menghubungi internet.
                Kunci disimpan terenkripsi di perangkat (SafeStorage) dan tidak pernah ditampilkan kembali.
                {!credentialMutationsAvailable && ' Menyimpan kunci belum aktif di versi ini.'}
              </InfoTip>
            </div>
          </div>
        </div>
        <div className="settings-row">
          <input
            type="password"
            autoComplete="off"
            className="form-input"
            aria-label="API key"
            placeholder="Tempel API key di sini"
            value={keyDraft}
            disabled={!credentialMutationsAvailable || pendingProvider !== null}
            onChange={event => setKeyDraft(event.target.value)}
          />
          <button
            className="btn btn-primary"
            disabled={
              !keyEntered
              || !targetProvider
              || targetProvider.inactive
              || !client.canMutate(targetProviderId)
              || pendingProvider !== null
            }
            onClick={submitCredential}
          >
            {credentialStatus?.providers?.[targetProviderId] === 'configured'
              ? `Ganti kunci ${targetProvider?.label ?? ''}`.trim()
              : `Simpan ke ${targetProvider?.label ?? 'penyedia'}`}
          </button>
          <button className="btn btn-outline" disabled={pendingProvider !== null || !keyEntered} onClick={clearDraft}>
            Batal
          </button>
        </div>
        {keyEntered && (
          <p role="status" className="settings-hint">
            {detectedProvider
              ? (targetProvider?.inactive
                ? `Terdeteksi: ${targetProvider.label}. Slot ini belum aktif, jadi kunci tidak dapat disimpan.`
                : `Terdeteksi: ${targetProvider?.label}. Kunci akan disimpan ke slot ini.`)
              : 'Penyedia tidak dikenali dari awalan kunci. Pilih penyedianya secara manual:'}
          </p>
        )}
        {keyEntered && !detectedProvider && (
          <label className="form-group" style={{ margin: '0.5rem 0 0' }}>
            <span className="settings-field-label">Penyedia</span>
            <select
              className="form-input"
              aria-label="Penyedia kunci"
              value={manualProvider}
              onChange={event => setManualProvider(event.target.value)}
            >
              {CREDENTIAL_PROVIDERS.filter(provider => !provider.inactive).map(provider => (
                <option key={provider.id} value={provider.id}>{provider.label}</option>
              ))}
            </select>
          </label>
        )}
        <ul className="settings-providers" aria-label="Status kunci per penyedia">
          {CREDENTIAL_PROVIDERS.map(provider => {
            const state = credentialStatus?.providers?.[provider.id] || 'tidak tersedia';
            const configured = state === 'configured';
            const pending = pendingProvider === provider.id;
            const providerMutationAvailable = client.canMutate(provider.id);
            return (
              <li key={provider.id} className="settings-provider">
                <span className="settings-provider-name">{provider.label}</span>
                {provider.inactive
                  ? <span className="settings-badge">belum aktif</span>
                  : <span className={`settings-badge${credentialStateTone(state)}`}>{credentialStateLabel(state)}</span>}
                {!provider.inactive && (
                  <button
                    className="btn btn-outline"
                    aria-label={`Hapus kunci ${provider.label}`}
                    disabled={!providerMutationAvailable || pending || !configured}
                    onClick={() => removeCredential(provider.id)}
                  >
                    Hapus kunci
                  </button>
                )}
                {provider.inactive && (
                  <p className="settings-provider-note">
                    Belum aktif{' '}
                    <InfoTip label="OpenAI belum aktif">
                      Slot OpenAI disiapkan, tetapi kunci belum dapat disimpan dan tidak dipakai untuk permintaan.
                    </InfoTip>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="settings-card" aria-labelledby="settings-model-title">
        <div className="settings-card-head">
          <div>
            <div className="settings-title-row">
              <h3 className="settings-card-title" id="settings-model-title">Model dan pemakaian</h3>
              <InfoTip label="Model dan pemakaian">
                Preferensi ini tidak menyimpan prompt, dokumen, credential, atau persetujuan pengiriman data.
              </InfoTip>
            </div>
          </div>
        </div>
        <div className="settings-fields">
          <label className="form-group">
            <span className="settings-field-label">Mode default</span>
            <select
              className="form-input"
              value={preferenceDraft.mode}
              onChange={event => setPreferenceDraft(current => ({ ...current, mode: event.target.value }))}
            >
              <option value="automatic">Otomatis — Rekomendasi UniMate</option>
              <option value="manual">Manual — Pilih sendiri</option>
            </select>
          </label>
          <label className="form-group">
            <span className="settings-field-label">Kebutuhan default</span>
            <select
              className="form-input"
              value={preferenceDraft.complexity}
              onChange={event => setPreferenceDraft(current => ({ ...current, complexity: event.target.value }))}
            >
              <option value="light">Ringan</option>
              <option value="medium">Sedang</option>
              <option value="heavy">Berat</option>
            </select>
          </label>
          <label className="form-group">
            <span className="settings-field-label">Model default</span>
            <select
              className="form-input"
              value={preferenceDraft.modelId}
              onChange={event => setPreferenceDraft(current => ({ ...current, modelId: event.target.value }))}
            >
              {AI_PREFERENCE_MODELS.map(model => (
                <option key={model.modelId} value={model.modelId} disabled={!model.selectable}>
                  {model.label}{model.selectable ? '' : ' — belum tersedia'}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="settings-check">
          <input type="checkbox" checked={preferenceDraft.preferFreeTier} disabled readOnly />
          Gunakan hanya model Free Tier yang diizinkan backend
        </label>
        <div className="settings-subsection">
          <AIUsagePanel status={preferenceStatus} onRefresh={refreshUsage} />
        </div>
        {preferenceStatus?.storage === 'corrupt' && (
          <p className="settings-hint settings-hint--danger">
            File preferensi terdeteksi rusak dan tidak akan ditimpa otomatis.
          </p>
        )}
        <div className="settings-actions">
          <button
            className="btn btn-primary"
            disabled={preferencePending || preferenceStatus?.storage === 'corrupt'}
            onClick={submitPreferences}
          >
            {preferencePending ? 'Menyimpan...' : 'Simpan Preferensi AI'}
          </button>
        </div>
      </section>

      <section className="settings-card" aria-labelledby="settings-budget-title">
        <div className="settings-card-head">
          <div>
            <div className="settings-title-row">
              <h3 className="settings-card-title" id="settings-budget-title">Batas biaya AI</h3>
              <InfoTip label="Batas biaya AI">
                UniMate menolak permintaan bila batas terlewati atau status batas tidak bisa dibaca. Estimasi bersifat konservatif dan bukan jaminan batas tagihan provider.
                {!budgetMutationsAvailable && ' Mengubah batas belum aktif di versi ini.'}
              </InfoTip>
            </div>
          </div>
          <span className={`settings-badge${budgetReady ? ' settings-badge--ok' : ''}`}>
            {budgetReady ? 'dikonfigurasi' : 'belum dikonfigurasi'}
          </span>
        </div>
        <dl className="settings-stats">
          <div className="settings-stat">
            <dt>Harian</dt>
            <dd>{budgetReady ? `${formatAIBudgetMicrousd(budgetStatus.dailyUsedMicrousd)} / ${formatAIBudgetMicrousd(budgetStatus.dailyLimitMicrousd)}` : 'belum tersedia'}</dd>
          </div>
          <div className="settings-stat">
            <dt>Bulanan</dt>
            <dd>{budgetReady ? `${formatAIBudgetMicrousd(budgetStatus.monthlyUsedMicrousd)} / ${formatAIBudgetMicrousd(budgetStatus.monthlyLimitMicrousd)}` : 'belum tersedia'}</dd>
          </div>
        </dl>
        <div className="settings-row">
          <input
            type="number"
            min="0.000001"
            max="1000"
            step="0.000001"
            className="form-input"
            aria-label="Batas anggaran harian AI dalam USD"
            placeholder="Batas harian (USD)"
            value={budgetDraft.daily}
            disabled={!budgetMutationsAvailable || budgetPending}
            onChange={event => setBudgetDraft(current => ({ ...current, daily: event.target.value }))}
          />
          <input
            type="number"
            min="0.000001"
            max="1000"
            step="0.000001"
            className="form-input"
            aria-label="Batas anggaran bulanan AI dalam USD"
            placeholder="Batas bulanan (USD)"
            value={budgetDraft.monthly}
            disabled={!budgetMutationsAvailable || budgetPending}
            onChange={event => setBudgetDraft(current => ({ ...current, monthly: event.target.value }))}
          />
          <button
            className="btn btn-primary"
            disabled={!budgetMutationsAvailable || budgetPending || budgetDraft.daily.length === 0 || budgetDraft.monthly.length === 0}
            onClick={submitBudget}
          >
            {budgetReady ? 'Ganti Batas' : 'Simpan Batas'}
          </button>
        </div>
      </section>

      <details className="settings-advanced">
        <summary>Lanjutan: status teknis dan model NVIDIA</summary>
        <div className="settings-advanced-body">
          <dl className="settings-facts">
            <dt>Target utama</dt>
            <dd>Electron packaged Windows</dd>
            <dt>Penyimpanan</dt>
            <dd>profil Electron yang sama pada setiap restart</dd>
            <dt>Layanan AI lokal</dt>
            <dd>{gatewayState} · AI production: {productionState}</dd>
            <dt>Routing</dt>
            <dd>mode otomatis memakai model bawaan · provider lain dipilih manual · tanpa fallback otomatis antar provider</dd>
            <dt>Model aktif</dt>
            <dd>{availableModels}</dd>
            <dt>Belum dapat dipilih</dt>
            <dd>{partialModels}</dd>
          </dl>
          <NvidiaModelSettings service={providerSettingsService} credentialConfigured={nvidiaConfigured} />
        </div>
      </details>
    </>
  );
}

const SETTINGS_SECTIONS = Object.freeze([
  Object.freeze({ id: 'ai', label: 'AI', hint: 'Kunci, model, biaya', Icon: Sparkles }),
  Object.freeze({ id: 'general', label: 'Umum', hint: 'Mode libur, pasang aplikasi', Icon: SlidersHorizontal }),
  Object.freeze({ id: 'reminders', label: 'Pengingat', hint: 'Tenggat dan notifikasi', Icon: Bell }),
  Object.freeze({ id: 'integrations', label: 'Integrasi', hint: 'GitHub', Icon: GitBranch }),
  Object.freeze({ id: 'data', label: 'Data dan Cadangan', hint: 'Ekspor dan pulihkan', Icon: Database }),
  Object.freeze({ id: 'privacy', label: 'Privasi', hint: 'Kebijakan dan izin AI', Icon: ShieldCheck }),
]);

const privacyDateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' });

function formatConsentDate(isoString) {
  const date = new Date(isoString);
  return Number.isNaN(date.getTime()) ? '-' : privacyDateFormat.format(date);
}

export default function Settings() {
  const { githubUser, setGithubUser, isHoliday, setIsHoliday } = useAppContext();
  const [githubInputValue, setGithubInputValue] = useState(githubUser);
  // Kunci dan model AI hanya berguna di aplikasi desktop; di Web/PWA seksi itu disembunyikan.
  const sections = isDesktopAIAvailable() ? SETTINGS_SECTIONS : SETTINGS_SECTIONS.filter(section => section.id !== 'ai');
  const [activeSection, setActiveSection] = useState(sections[0].id);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const privacyConsent = readPrivacyConsent();
  const active = sections.find(section => section.id === activeSection) ?? sections[0];

  const handleSaveGithub = (event) => {
    event.preventDefault();
    setGithubUser(githubInputValue);
    toast.success('Username GitHub berhasil disimpan!');
  };

  const toggleHolidayMode = (e) => {
    const checked = e.target.checked;
    setIsHoliday(checked);
    window.dispatchEvent(new Event('storage'));
    toast.success(checked ? 'Mode Libur Diaktifkan!' : 'Mode Libur Dimatikan');
  };

  return (
    <div className="page-container settings">
      <div className="page-header" style={{ marginBottom: '1.5rem' }}>
        <h1 className="page-title">Pengaturan</h1>

      </div>

      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Kategori pengaturan">
          {sections.map(({ id, label, hint, Icon }) => (
            <button
              key={id}
              type="button"
              className="settings-nav-item"
              aria-current={id === active.id ? 'page' : undefined}
              onClick={() => setActiveSection(id)}
            >
              <Icon size={18} className="settings-nav-icon" aria-hidden="true" />
              <span className="settings-nav-text">
                <span className="settings-nav-label">{label}</span>
                <span className="settings-nav-hint">{hint}</span>
              </span>
            </button>
          ))}
        </nav>

        <div className="settings-panel">
          <h2 className="settings-panel-title">{active.label}</h2>

          {active.id === 'ai' && <CredentialSettingsSection />}

          {active.id === 'general' && <InstallAppCard />}

          {active.id === 'general' && (
            <section className="settings-card" aria-labelledby="settings-holiday-title">
              <div className="settings-toggle">
                <div>
                  <div className="settings-title-row">
                    <h3 className="settings-card-title" id="settings-holiday-title">
                      <Sun size={18} aria-hidden="true" style={{ verticalAlign: '-3px', marginRight: '0.5rem' }} />
                      Mode Libur Semester
                    </h3>
                    <InfoTip label="Mode Libur Semester">
                      Menonaktifkan jadwal kelas harian dan mengosongkan area Dashboard. Matikan lagi saat semester baru dimulai.
                    </InfoTip>
                  </div>
                </div>
                <input
                  type="checkbox"
                  role="switch"
                  className="settings-switch"
                  aria-labelledby="settings-holiday-title"
                  checked={isHoliday}
                  onChange={toggleHolidayMode}
                />
              </div>
            </section>
          )}

          {active.id === 'reminders' && <ReminderSettings />}

          {active.id === 'integrations' && (
            <section className="settings-card" aria-labelledby="settings-github-title">
              <div className="settings-card-head">
                <div>
                  <div className="settings-title-row">
                    <h3 className="settings-card-title" id="settings-github-title">GitHub</h3>
                    <InfoTip label="GitHub">
                      Username publik GitHub dipakai untuk menarik daftar repositori ke Project Workspace. Tanpa token.
                    </InfoTip>
                  </div>
                </div>
              </div>
              <form className="settings-row" onSubmit={handleSaveGithub}>
                <input
                  type="text"
                  className="form-input"
                  aria-label="Username GitHub"
                  placeholder="Username GitHub (misal: octocat)"
                  autoComplete="off"
                  value={githubInputValue}
                  onChange={(e) => setGithubInputValue(e.target.value)}
                />
                <button type="submit" className="btn btn-primary">
                  <Save size={18} aria-hidden="true" /> Simpan username
                </button>
              </form>
            </section>
          )}

          {active.id === 'data' && (
            <section className="settings-card" aria-labelledby="settings-backup-title">
              <div className="settings-card-head">
                <div>
                  <div className="settings-title-row">
                    <h3 className="settings-card-title" id="settings-backup-title">Pencadangan Data</h3>
                    <InfoTip label="Pencadangan Data">
                      Ekspor seluruh data akademik ke berkas JSON, atau pulihkan dari cadangan sebelumnya.
                    </InfoTip>
                  </div>
                </div>
              </div>
              <DataBackup />
            </section>
          )}

          {active.id === 'privacy' && (
            <section className="settings-card" aria-labelledby="settings-privacy-title">
              <div className="settings-card-head">
                <div>
                  <h3 className="settings-card-title" id="settings-privacy-title">{PRIVACY_POLICY_TITLE}</h3>
                  <p className="settings-card-desc">
                    {privacyConsent
                      ? `Kamu menyetujui kebijakan ini (versi ${privacyConsent.version}) pada ${formatConsentDate(privacyConsent.acceptedAt)}.`
                      : 'Belum ada persetujuan tercatat.'}
                  </p>
                </div>
                <span className="settings-badge settings-badge--ok">Disetujui</span>
              </div>
              <PrivacyPolicyBody />
              <div className="settings-actions">
                <button type="button" className="btn btn-outline" onClick={() => setRevokeOpen(true)}>
                  Cabut persetujuan
                </button>
                <InfoTip label="Cabut persetujuan">
                  Mencabut persetujuan mengunci UniMate sampai kamu menyetujui kebijakan ini lagi. Datamu tidak dihapus.
                </InfoTip>
              </div>
            </section>
          )}
        </div>
      </div>

      {revokeOpen && (
        <ConfirmDialog
          isOpen={true}
          title="Cabut persetujuan?"
          message="UniMate akan terkunci sampai kamu menyetujui kebijakan privasi lagi. Datamu tidak dihapus."
          icon={ShieldCheck}
          confirmText="Ya, cabut"
          cancelText="Batal"
          onConfirm={() => {
            setRevokeOpen(false);
            revokePrivacyConsent();
          }}
          onCancel={() => setRevokeOpen(false)}
        />
      )}
    </div>
  );
}
