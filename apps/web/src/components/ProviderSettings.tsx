import { useCallback, useEffect, useState } from "react";
import {
  type AiKeyPayload,
  type AiKeyStatus,
  apiActivateAiKey,
  apiForgetAiKey,
  apiGetAiKey,
  apiListAiModels,
  apiTestAiKey,
  type ProviderModelOption,
} from "../api.ts";
import { type StringKey, t } from "../i18n.ts";
import { useSession } from "../session.tsx";
import { Icon } from "./Icon.tsx";
import { Modal } from "./Modal.tsx";

const PROVIDERS = [
  { id: "openai", label: "OpenAI", cls: "p-openai" },
  { id: "anthropic", label: "Anthropic", cls: "p-anthropic" },
  { id: "google", label: "Google", cls: "p-google" },
  { id: "deepseek", label: "DeepSeek", cls: "p-deepseek" },
  { id: "workers-ai", label: "Workers AI (Cloudflare)", cls: "p-workers" },
  { id: "openai-compatible", label: "OpenAI-compatible", cls: "p-compat" },
] as const;

type ProviderId = (typeof PROVIDERS)[number]["id"];

const CURATED_MODELS: Record<ProviderId, ProviderModelOption[]> = {
  openai: [
    { id: "gpt-4o-mini" },
    { id: "gpt-4o" },
    { id: "gpt-4.1-mini" },
    { id: "gpt-4.1" },
    { id: "o4-mini" },
  ],
  anthropic: [
    { id: "claude-sonnet-4-5" },
    { id: "claude-3-5-sonnet-latest" },
    { id: "claude-3-5-haiku-latest" },
  ],
  google: [{ id: "gemini-2.5-flash" }, { id: "gemini-2.5-pro" }, { id: "gemini-2.0-flash" }],
  deepseek: [{ id: "deepseek-chat" }, { id: "deepseek-reasoner" }],
  "workers-ai": [
    { id: "@cf/meta/llama-3.1-8b-instruct" },
    { id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" },
  ],
  "openai-compatible": [],
};

const PROVIDER_LINKS: Partial<Record<ProviderId, { keys: string; pricing: string }>> = {
  openai: {
    keys: "https://platform.openai.com/api-keys",
    pricing: "https://openai.com/api/pricing/",
  },
  anthropic: {
    keys: "https://console.anthropic.com/settings/keys",
    pricing: "https://www.anthropic.com/pricing",
  },
  google: {
    keys: "https://aistudio.google.com/apikey",
    pricing: "https://ai.google.dev/pricing",
  },
  deepseek: {
    keys: "https://platform.deepseek.com/api_keys",
    pricing: "https://api-docs.deepseek.com/quick_start/pricing",
  },
  "workers-ai": {
    keys: "https://dash.cloudflare.com/profile/api-tokens",
    pricing: "https://developers.cloudflare.com/workers-ai/platform/pricing/",
  },
};

type KeyState =
  | "none"
  | "testing"
  | "ready"
  | "expired"
  | "rejected"
  | "billing"
  | "model"
  | "rate"
  | "timeout"
  | "invalid"
  | "config";

const PROVIDER_ALIAS: Record<string, ProviderId> = {
  openai: "openai",
  anthropic: "anthropic",
  google: "google",
  gemini: "google",
  deepseek: "deepseek",
  workers: "workers-ai",
  "workers-ai": "workers-ai",
  cloudflare: "workers-ai",
  compat: "openai-compatible",
  "openai-compatible": "openai-compatible",
};

const ERROR_STATES: KeyState[] = ["rejected", "billing", "model", "rate", "timeout", "config"];

const ERR_META: Record<
  string,
  { tone: string; icon: Parameters<typeof Icon>[0]["name"]; title: StringKey; body: StringKey }
> = {
  rejected: {
    tone: "err",
    icon: "octagon-x",
    title: "provider.eRejectedT",
    body: "provider.eRejectedB",
  },
  billing: {
    tone: "warn",
    icon: "circle-slash",
    title: "provider.eBillingT",
    body: "provider.eBillingB",
  },
  model: { tone: "warn", icon: "ban", title: "provider.eModelT", body: "provider.eModelB" },
  rate: { tone: "warn", icon: "gauge", title: "provider.eRateT", body: "provider.eRateB" },
  timeout: {
    tone: "warn",
    icon: "timer-off",
    title: "provider.eTimeoutT",
    body: "provider.eTimeoutB",
  },
  invalid: {
    tone: "err",
    icon: "file-text",
    title: "provider.eInvalidT",
    body: "provider.eInvalidB",
  },
  config: {
    tone: "warn",
    icon: "circle-alert",
    title: "provider.eConfigT",
    body: "provider.eConfigB",
  },
};

function ProviderLogo({ id }: { id: ProviderId }) {
  const base = "/brand/providers/";
  if (id === "openai") {
    return (
      <>
        <img className="lt" src={`${base}openai-blossom-black.svg`} alt="" />
        <img className="dk" src={`${base}openai-blossom-white.svg`} alt="" />
      </>
    );
  }
  if (id === "anthropic") {
    return <img src={`${base}anthropic-icon.png`} alt="" />;
  }
  if (id === "google") return <img src={`${base}gemini-star.svg`} alt="" />;
  if (id === "deepseek") return <img src={`${base}deepseek-icon.svg`} alt="" />;
  if (id === "workers-ai") return <img src={`${base}cloudflare-cloud.svg`} alt="" />;
  return (
    <span className="generic">
      <Icon name="server" />
    </span>
  );
}

function devParam(name: string): string | null {
  if (!import.meta.env.DEV) return null;
  return new URLSearchParams(window.location.search).get(name);
}

export function ProviderSettings() {
  const { lang } = useSession();
  const devState = devParam("keyst");
  const devProvider = devParam("provider");
  const devModal = devParam("modal");

  const initialProvider = devProvider ? (PROVIDER_ALIAS[devProvider] ?? "openai") : "openai";
  const [status, setStatus] = useState<AiKeyStatus>({ active: false });
  const [prov, setProv] = useState<ProviderId>(initialProvider);
  const [apiKey, setApiKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [accountId, setAccountId] = useState("");
  const [modelByProv, setModelByProv] = useState<Record<string, string>>({
    openai: CURATED_MODELS.openai[0]?.id ?? "",
    anthropic: CURATED_MODELS.anthropic[0]?.id ?? "",
    google: CURATED_MODELS.google[0]?.id ?? "",
    deepseek: CURATED_MODELS.deepseek[0]?.id ?? "",
    "workers-ai": CURATED_MODELS["workers-ai"][0]?.id ?? "",
    "openai-compatible": "",
  });
  const [loadedModelsByProv, setLoadedModelsByProv] = useState<
    Record<string, ProviderModelOption[]>
  >({});
  const [manualModelByProv, setManualModelByProv] = useState<Record<string, boolean>>({});
  const [showKey, setShowKey] = useState(false);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(devState === "testing");
  const [loadingModels, setLoadingModels] = useState(false);
  const [testVerifiedModel, setTestVerifiedModel] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [errCode, setErrCode] = useState<string | null>(
    devState && [...ERROR_STATES, "invalid"].includes(devState as KeyState) ? devState : null,
  );
  const [toast, setToast] = useState<string | null>(null);
  const [showForget, setShowForget] = useState(devModal === "forget");

  const refresh = useCallback(async () => {
    try {
      const s = await apiGetAiKey();
      setStatus(s);
      if (s.provider && !devProvider) {
        const pid = PROVIDER_ALIAS[s.provider] ?? "openai";
        setProv(pid);
        if (s.model) {
          setModelByProv((prev) => ({ ...prev, [pid]: s.model ?? prev[pid] ?? "" }));
        }
      }
    } catch {
      setStatus({ active: false });
    }
  }, [devProvider]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const devActive = devState !== null && devState !== "none";
  const savedProv: string | null = devActive ? prov : (status.provider ?? null);

  const stateFor = (p: ProviderId): KeyState => {
    if (busy && p === prov) return "testing";
    if (devActive && p === prov) return devState as KeyState;
    if (errCode && p === prov) return errCode as KeyState;
    const isSaved = p === savedProv;
    if (!isSaved) return "none";
    if (status.active && p === status.provider) return "ready";
    if (status.code && p === status.provider) {
      const code = status.code;
      if (code === "expired" || code === "invalid" || ERROR_STATES.includes(code as KeyState))
        return code as KeyState;
    }
    return "none";
  };

  const kst = stateFor(prov);
  const errorMeta = ERR_META[kst];
  const savedCount = ["ready", "testing", ...ERROR_STATES].includes(kst) ? 1 : 0;
  const provLabel = PROVIDERS.find((p) => p.id === prov)?.label ?? "";
  const provLinks = PROVIDER_LINKS[prov];
  const currentModel = modelByProv[prov] ?? "";
  const modelOptions = loadedModelsByProv[prov] ?? CURATED_MODELS[prov];
  const isManualModel = Boolean(manualModelByProv[prov]);

  const setCurrentModel = (next: string) => {
    setModelByProv((prev) => ({ ...prev, [prov]: next }));
    setTestVerifiedModel(null);
    if (errCode === "model" || errCode === "config") setErrCode(null);
  };

  const payload = (): AiKeyPayload => ({
    provider: prov,
    apiKey: apiKey.trim(),
    model: currentModel.trim() || undefined,
    baseUrl: prov === "openai-compatible" ? baseUrl.trim() || undefined : undefined,
    accountId: prov === "workers-ai" ? accountId.trim() || undefined : undefined,
  });

  const validateFields = (opts: { requireModel: boolean; requireAck: boolean }): boolean => {
    if (!apiKey.trim()) {
      setToast(t(lang, "provider.needKey"));
      setErrCode("rejected");
      return false;
    }
    if (prov === "openai-compatible" && !baseUrl.trim()) {
      setToast(t(lang, "provider.needBaseUrl"));
      setErrCode("config");
      return false;
    }
    if (prov === "workers-ai" && !accountId.trim()) {
      setToast(t(lang, "provider.needAccountId"));
      setErrCode("config");
      return false;
    }
    if (opts.requireModel && !currentModel.trim()) {
      setToast(t(lang, "provider.needModel"));
      setErrCode("model");
      return false;
    }
    if (opts.requireAck && !ack) {
      setToast(t(lang, "provider.needAck"));
      return false;
    }
    return true;
  };

  const loadModels = async () => {
    if (!validateFields({ requireModel: false, requireAck: false })) return;
    setLoadingModels(true);
    setErrCode(null);
    setTestVerifiedModel(null);
    try {
      const { models } = await apiListAiModels({
        provider: prov,
        apiKey: apiKey.trim(),
        baseUrl: prov === "openai-compatible" ? baseUrl.trim() || undefined : undefined,
        accountId: prov === "workers-ai" ? accountId.trim() || undefined : undefined,
      });
      setLoadedModelsByProv((prev) => ({ ...prev, [prov]: models }));
      setManualModelByProv((prev) => ({ ...prev, [prov]: false }));
      if (models.length > 0 && !models.some((m) => m.id === currentModel)) {
        setModelByProv((prev) => ({ ...prev, [prov]: models[0]?.id ?? "" }));
      }
      setToast(t(lang, "provider.modelsLoadedToast", { n: models.length }));
    } catch (e) {
      const code = (e as { code?: string })?.code ?? "timeout";
      setErrCode(code);
      if (prov === "openai-compatible" && code === "model") {
        setManualModelByProv((prev) => ({ ...prev, [prov]: true }));
      }
    } finally {
      setLoadingModels(false);
    }
  };

  const testConnection = async () => {
    if (!validateFields({ requireModel: true, requireAck: false })) return;
    setBusy(true);
    setErrCode(null);
    setTestVerifiedModel(null);
    try {
      const res = await apiTestAiKey(payload());
      setTestVerifiedModel(res.model ?? currentModel.trim());
      setToast(t(lang, "provider.testOk"));
    } catch (e) {
      const code = (e as { code?: string })?.code ?? "timeout";
      setErrCode(code);
    } finally {
      setBusy(false);
    }
  };

  const activate = async () => {
    if (!validateFields({ requireModel: true, requireAck: true })) return;
    setBusy(true);
    setErrCode(null);
    setTestVerifiedModel(null);
    try {
      const s = await apiActivateAiKey(payload());
      setStatus(s);
      setApiKey("");
      setReplacing(false);
      setToast(t(lang, "provider.activatedToast"));
    } catch (e) {
      const code = (e as { code?: string })?.code ?? "timeout";
      setErrCode(code);
    } finally {
      setBusy(false);
    }
  };

  const forget = async () => {
    await apiForgetAiKey().catch(() => {});
    setShowForget(false);
    setReplacing(false);
    setApiKey("");
    setErrCode(null);
    setTestVerifiedModel(null);
    setToast(t(lang, "provider.forgotToast"));
    await refresh();
  };

  const statusText = (s: KeyState): { cls: string; key: StringKey } => {
    if (s === "ready") return { cls: "ok", key: "provider.statusSaved" };
    if (s === "testing") return { cls: "", key: "provider.statusTesting" };
    if (s === "expired") return { cls: "warn", key: "provider.statusForgotten" };
    if (ERROR_STATES.includes(s) || s === "invalid")
      return { cls: "err", key: "provider.statusAttention" };
    return { cls: "", key: "provider.notSet" };
  };

  const readyPanel = () => (
    <section className="card kform">
      <div className="kform-hd">
        <div className="kform-title">
          <h2>{provLabel}</h2>
          <span className="badge ok">
            <span className="dot" />
            {t(lang, "provider.active")}
          </span>
        </div>
      </div>
      <div className="ready">
        <div className="rt">
          <span className="m-ico ok">
            <Icon name="shield-check" />
          </span>
          <div>
            <b>{t(lang, "provider.activeTitle")}</b>
            <div className="small muted">{t(lang, "provider.activeBody")}</div>
          </div>
        </div>
        <ul className="klife">
          <li>
            <Icon name="monitor" size="sm" />
            <span>{t(lang, "provider.lifeMonitor")}</span>
          </li>
          <li>
            <Icon name="log-out" size="sm" />
            <span>{t(lang, "provider.lifeSignout")}</span>
          </li>
          <li>
            <Icon name="clock" size="sm" />
            <span>{t(lang, "provider.lifeIdle")}</span>
          </li>
        </ul>
        <div className="kmask">••••••••••••••••</div>
        <span className="tiny muted">{t(lang, "provider.maskNote")}</span>
      </div>
      <div className="fld">
        <span className="label">{t(lang, "provider.modelLabel")}</span>
        <input
          className="field mono"
          readOnly
          value={status.model || currentModel || t(lang, "provider.modelOption")}
        />
      </div>
      <div className="kact">
        <button type="button" className="btn danger" onClick={() => setShowForget(true)}>
          <Icon name="trash-2" size="sm" />
          {t(lang, "provider.forget")}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setErrCode(null);
            setTestVerifiedModel(null);
            setReplacing(true);
          }}
        >
          <Icon name="refresh-cw" size="sm" />
          {t(lang, "provider.replace")}
        </button>
      </div>
    </section>
  );

  const selectPlaceholder = (): string => {
    if (!apiKey.trim()) return t(lang, "provider.pasteKeyFirst");
    if (prov === "openai-compatible" && !baseUrl.trim()) return t(lang, "provider.needBaseUrl");
    if (prov === "workers-ai" && !accountId.trim()) return t(lang, "provider.needAccountId");
    return t(lang, "provider.clickLoadModels");
  };

  const activeBadge = statusText(kst);

  const connectPanel = () => (
    <section className="card kform">
      <div className="kform-hd">
        <div className="kform-title">
          <h2>{provLabel}</h2>
          <span className={`badge ${activeBadge.cls}`}>
            <span className="dot" />
            {t(lang, activeBadge.key)}
          </span>
        </div>
        {provLinks ? (
          <a
            href={provLinks.keys}
            target="_blank"
            rel="noreferrer"
            className="lnk small"
            style={{ color: "var(--accent)", fontWeight: 700, textDecoration: "none" }}
          >
            {t(lang, "provider.whereKey")} <Icon name="external-link" size="sm" />
          </a>
        ) : null}
      </div>

      <hr className="ksep" />

      {kst === "expired" ? (
        <div className="note warn">
          <Icon name="timer-off" />
          <div>
            <b>{t(lang, "provider.expiredTitle")}</b> {t(lang, "provider.expiredBody")}
          </div>
        </div>
      ) : null}
      {kst !== "expired" && errorMeta ? (
        <div className={`note ${errorMeta.tone}`}>
          <Icon name={errorMeta.icon} />
          <div>
            <b>{t(lang, errorMeta.title)}</b> {t(lang, errorMeta.body).replace("OpenAI", provLabel)}
          </div>
        </div>
      ) : null}
      {testVerifiedModel ? (
        <div className="note ok">
          <Icon name="circle-check" />
          <div>
            <b>{t(lang, "provider.testConnOkTitle")}</b>{" "}
            {t(lang, "provider.testConnOkBody", { model: testVerifiedModel })}
          </div>
        </div>
      ) : null}

      {/* 1. API key */}
      <div className="fld">
        <label className="label" htmlFor="key">
          {t(lang, "provider.keyLabelFor", { provider: provLabel })}
        </label>
        <div className="krow">
          <input
            id="key"
            className={`field mono${kst === "rejected" ? " err" : ""}`}
            type={showKey ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            placeholder={
              prov === "openai" || prov === "openai-compatible"
                ? "sk-..."
                : t(lang, "provider.keyPlaceholder", { provider: provLabel })
            }
            value={apiKey}
            onChange={(e) => {
              setApiKey(e.target.value);
              setTestVerifiedModel(null);
              if (errCode === "rejected") setErrCode(null);
            }}
          />
          <button
            type="button"
            className="btn icon krow-icon"
            aria-label={t(lang, showKey ? "provider.hide" : "provider.show")}
            title={t(lang, showKey ? "provider.hide" : "provider.show")}
            onClick={() => setShowKey((v) => !v)}
          >
            <Icon name={showKey ? "eye-off" : "eye"} />
          </button>
        </div>
        <span className="hint">{t(lang, "provider.keyLoadHint")}</span>
      </div>

      {/* 2. Base API URL / Cloudflare Account ID */}
      {prov === "openai-compatible" ? (
        <div className="kbox">
          <div className="fld">
            <label className="label" htmlFor="base">
              {t(lang, "provider.baseApiUrlLabel")}
            </label>
            <input
              id="base"
              className={`field mono${kst === "config" && !baseUrl.trim() ? " err" : ""}`}
              type="url"
              placeholder={t(lang, "provider.baseApiUrlPlaceholder")}
              value={baseUrl}
              onChange={(e) => {
                setBaseUrl(e.target.value);
                setTestVerifiedModel(null);
                if (errCode === "config") setErrCode(null);
              }}
            />
            <span className="hint">{t(lang, "provider.baseApiUrlHint")}</span>
          </div>
        </div>
      ) : null}

      {prov === "workers-ai" ? (
        <div className="kbox">
          <div className="fld">
            <label className="label" htmlFor="accountId">
              {t(lang, "provider.accountLabel")}
            </label>
            <input
              id="accountId"
              className={`field mono${kst === "config" && !accountId.trim() ? " err" : ""}`}
              placeholder={t(lang, "provider.accountIdPlaceholder")}
              value={accountId}
              onChange={(e) => {
                setAccountId(e.target.value);
                setTestVerifiedModel(null);
                if (errCode === "config") setErrCode(null);
              }}
            />
            <span className="hint">{t(lang, "provider.accountIdHint")}</span>
          </div>
        </div>
      ) : null}

      {/* 3. Model */}
      <div className="fld">
        <label className="label" htmlFor="model">
          {t(lang, "provider.modelLabel")}
        </label>
        <div className="krow">
          <select
            className={`field${kst === "model" ? " err" : ""}`}
            id="model"
            value={isManualModel ? "__custom__" : currentModel}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "__custom__") {
                setManualModelByProv((prev) => ({ ...prev, [prov]: true }));
                setTestVerifiedModel(null);
              } else {
                setManualModelByProv((prev) => ({ ...prev, [prov]: false }));
                setCurrentModel(val);
              }
            }}
          >
            {modelOptions.length === 0 ? (
              <option value="">{selectPlaceholder()}</option>
            ) : !currentModel && !isManualModel ? (
              <option value="">{t(lang, "provider.selectModel")}</option>
            ) : null}
            {modelOptions.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label && m.label !== m.id ? `${m.label} (${m.id})` : m.id}
              </option>
            ))}
            <option value="__custom__">{t(lang, "provider.customModelOption")}</option>
          </select>
          <button
            type="button"
            className={`btn krow-btn${loadingModels ? " busy" : ""}`}
            disabled={loadingModels || busy}
            onClick={() => void loadModels()}
          >
            {loadingModels ? (
              <>
                <Icon name="loader-circle" className="spin" size="sm" />
                {t(lang, "provider.loadingModels")}
              </>
            ) : (
              t(lang, "provider.loadModels")
            )}
          </button>
        </div>
        {isManualModel ? (
          <input
            id="cmodel"
            className={`field mono${kst === "model" && !currentModel.trim() ? " err" : ""}`}
            placeholder={t(lang, "provider.modelNamePlaceholder")}
            value={currentModel}
            onChange={(e) => setCurrentModel(e.target.value)}
          />
        ) : null}
        <span className="hint">{t(lang, "provider.selectModelHint")}</span>
      </div>

      <label className="check small">
        <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />{" "}
        {t(lang, "provider.ack", { provider: provLabel })}
      </label>

      <hr className="ksep" />

      <div className="kform-ft">
        <div className="kform-lock tiny muted">
          <Icon name="lock" size="sm" />
          <span>{t(lang, "provider.lockNote")}</span>
        </div>
        <div className="kact kact-end">
          {replacing ? (
            <button
              type="button"
              className="btn ghost"
              disabled={busy}
              onClick={() => {
                setReplacing(false);
                setErrCode(null);
              }}
            >
              {t(lang, "provider.cancelReplace")}
            </button>
          ) : null}
          <button
            type="button"
            className={`btn${busy ? " busy" : ""}`}
            disabled={busy || loadingModels}
            onClick={() => void testConnection()}
          >
            {t(lang, "provider.testConn")}
          </button>
          <button
            type="button"
            className={`btn primary${busy ? " busy" : ""}`}
            disabled={busy || loadingModels}
            onClick={() => void activate()}
          >
            {busy ? (
              <>
                <Icon name="loader-circle" className="spin" size="sm" />
                {t(lang, "provider.testing")}
              </>
            ) : (
              t(lang, "provider.saveActivate")
            )}
          </button>
        </div>
      </div>

      {provLinks ? (
        <div className="kform-sub">
          <a
            href={provLinks.pricing}
            target="_blank"
            rel="noreferrer"
            className="lnk small"
            style={{ color: "var(--ink-soft)", fontWeight: 600 }}
          >
            {t(lang, "provider.officialPricing")} <Icon name="external-link" size="sm" />
          </a>
        </div>
      ) : null}
    </section>
  );

  return (
    <div className="pgrid prov-page">
      <div className="llm-top">
        <section className="card llm">
          <div className="llm-h">
            <h2>{t(lang, "provider.title")}</h2>
            <span className="llm-c">
              <b>{savedCount}</b> {t(lang, "provider.savedCount")}
            </span>
          </div>
          {/* biome-ignore lint/a11y/useSemanticElements: design uses a div grid, not a fieldset */}
          <div className="provs" role="group" aria-label={t(lang, "provider.title")}>
            {PROVIDERS.map((p) => {
              const s = stateFor(p.id);
              const st = statusText(s);
              return (
                <button
                  key={p.id}
                  type="button"
                  className="prov"
                  aria-pressed={prov === p.id}
                  onClick={() => {
                    setProv(p.id);
                    setErrCode(null);
                    setTestVerifiedModel(null);
                    setReplacing(false);
                  }}
                >
                  <span className={`plogo ${p.cls}`}>
                    <ProviderLogo id={p.id} />
                  </span>
                  <span className="pn">
                    <b>{p.label}</b>
                    <span className={`pst ${st.cls}`}>
                      <span className="dot" />
                      {t(lang, st.key)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="tiny muted">{t(lang, "provider.pickOne")}</p>
        </section>
      </div>
      <div style={{ display: "grid", gap: 16 }}>
        {kst === "ready" && !replacing ? readyPanel() : connectPanel()}
      </div>
      <aside className="card flowbox">
        <h3>
          <Icon name="shield-check" size="sm" /> {t(lang, "provider.flowTitle")}
        </h3>
        <ol className="fsteps">
          <li>{t(lang, "provider.flow1")}</li>
          <li>{t(lang, "provider.flow2")}</li>
          <li>{t(lang, "provider.flow3")}</li>
          <li>{t(lang, "provider.flow4")}</li>
        </ol>
        <div className="tiny muted">{t(lang, "provider.neverStored")}</div>
        <div className="never">
          {(
            [
              "provider.chipDatabase",
              "provider.chipLocal",
              "provider.chipLogs",
              "provider.chipAnalytics",
              "provider.chipDecks",
              "provider.chipExports",
              "provider.chipErrors",
            ] as StringKey[]
          ).map((k) => (
            <span key={k}>
              <Icon name="ban" /> {t(lang, k)}
            </span>
          ))}
        </div>
        <div className="note">
          <Icon name="info" />
          <div className="small">{t(lang, "provider.neverNote")}</div>
        </div>
      </aside>

      {toast ? (
        <p
          className="note fixed bottom-5 right-5 z-50 shadow-lg"
          role="status"
          style={{ maxWidth: 360 }}
        >
          {toast}
        </p>
      ) : null}

      {showForget ? (
        <Modal
          onClose={() => setShowForget(false)}
          icon="key-round"
          iconClass="warn"
          title={t(lang, "provider.forgetTitle")}
          subtitle={t(lang, "provider.forgetSub")}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setShowForget(false)}>
                {t(lang, "provider.keepKey")}
              </button>
              <button type="button" className="btn danger" onClick={() => void forget()}>
                <Icon name="trash-2" size="sm" />
                {t(lang, "provider.forgetKey")}
              </button>
            </>
          }
        >
          <div className="note warn">
            <Icon name="triangle-alert" />
            <div>{t(lang, "provider.forgetWarn")}</div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
