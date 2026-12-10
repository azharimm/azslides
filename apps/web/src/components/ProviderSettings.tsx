import { useCallback, useEffect, useState } from "react";
import {
  type AiKeyPayload,
  type AiKeyStatus,
  apiActivateAiKey,
  apiForgetAiKey,
  apiGetAiKey,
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
  | "invalid";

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

const ERROR_STATES: KeyState[] = ["rejected", "billing", "model", "rate", "timeout"];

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
    return (
      <>
        <img className="lt" src={`${base}anthropic-wordmark-black.svg`} alt="" />
        <img className="dk" src={`${base}anthropic-wordmark-white.svg`} alt="" />
      </>
    );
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
  const [model, setModel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(devState === "testing");
  const [errCode, setErrCode] = useState<string | null>(
    devState && [...ERROR_STATES, "invalid"].includes(devState as KeyState) ? devState : null,
  );
  const [toast, setToast] = useState<string | null>(null);
  const [showForget, setShowForget] = useState(devModal === "forget");

  const refresh = useCallback(async () => {
    try {
      const s = await apiGetAiKey();
      setStatus(s);
      if (s.provider && !devProvider) setProv(PROVIDER_ALIAS[s.provider] ?? "openai");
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
    const isSaved = p === savedProv;
    if (!isSaved && !(devActive && p === prov)) return "none";
    if (busy && p === prov) return "testing";
    if (devActive && p === prov) return devState as KeyState;
    if (status.active && p === status.provider) return "ready";
    if (errCode && p === prov) return errCode as KeyState;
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

  const payload = (): AiKeyPayload => ({
    provider: prov,
    apiKey,
    model: model.trim() || undefined,
    baseUrl: prov === "openai-compatible" ? baseUrl.trim() || undefined : undefined,
  });

  const activate = async () => {
    if (!apiKey) {
      setToast(t(lang, "provider.needKey"));
      return;
    }
    if (!ack) {
      setToast(t(lang, "provider.needAck"));
      return;
    }
    setBusy(true);
    setErrCode(null);
    try {
      const s = await apiActivateAiKey(payload());
      setStatus(s);
      setApiKey("");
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
    setApiKey("");
    setErrCode(null);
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
      <h2>{PROVIDERS.find((p) => p.id === prov)?.label}</h2>
      <div className="ready">
        <div className="rt">
          <span className="m-ico ok">
            <Icon name="shield-check" />
          </span>
          <div>
            <b>{t(lang, "provider.activeTitle")}</b>
            <div className="small muted">{t(lang, "provider.activeBody")}</div>
          </div>
          <span className="badge ok rst">
            <span className="dot" />
            {t(lang, "provider.active")}
          </span>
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
        <select className="field" disabled>
          <option>{t(lang, "provider.modelOption")}</option>
        </select>
      </div>
      <div className="kact">
        <button type="button" className="btn danger" onClick={() => setShowForget(true)}>
          <Icon name="trash-2" size="sm" />
          {t(lang, "provider.forget")}
        </button>
        <button type="button" className="btn" onClick={() => void refresh()}>
          <Icon name="refresh-cw" size="sm" />
          {t(lang, "provider.replace")}
        </button>
      </div>
    </section>
  );

  const connectPanel = () => (
    <section className="card kform">
      <div
        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}
      >
        <h2>
          {t(lang, "provider.connect")}
          {PROVIDERS.find((p) => p.id === prov)?.label}
        </h2>
        <button
          type="button"
          className="lnk small"
          style={{ color: "var(--accent)", fontWeight: 700, textDecoration: "none" }}
        >
          {t(lang, "provider.whereKey")} <Icon name="external-link" size="sm" />
        </button>
      </div>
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
            <b>{t(lang, errorMeta.title)}</b>{" "}
            {t(lang, errorMeta.body).replace(
              "OpenAI",
              PROVIDERS.find((p) => p.id === prov)?.label ?? "",
            )}
          </div>
        </div>
      ) : null}
      {prov === "openai-compatible" ? (
        <div className="cfields">
          <div className="fld">
            <label className="label" htmlFor="base">
              {t(lang, "provider.baseUrlLabel")}
            </label>
            <input
              id="base"
              className="field mono"
              type="url"
              placeholder="https://api.example.com/v1"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
            />
            <span className="hint">{t(lang, "provider.baseUrlHint")}</span>
          </div>
          <div className="fld">
            <label className="label" htmlFor="cmodel">
              {t(lang, "provider.modelName")}
            </label>
            <input
              id="cmodel"
              className="field mono"
              placeholder={t(lang, "provider.modelNamePlaceholder")}
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
          </div>
        </div>
      ) : null}
      <div className="fld">
        <label className="label" htmlFor="model">
          {t(lang, "provider.modelLabel")}
        </label>
        <select className="field" id="model">
          <option>{t(lang, "provider.modelOption")}</option>
        </select>
        <span className="hint">{t(lang, "provider.modelHint")}</span>
      </div>
      <div className="fld">
        <label className="label" htmlFor="key">
          {t(lang, "provider.keyLabel")}
        </label>
        <div className="inwrap">
          <input
            id="key"
            className={`field mono${kst === "rejected" ? " err" : ""}`}
            type={showKey ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            placeholder={t(lang, "provider.keyPlaceholder", {
              provider: PROVIDERS.find((p) => p.id === prov)?.label ?? "",
            })}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
          <button
            type="button"
            className="in-btn"
            aria-label={t(lang, "provider.showKey")}
            onClick={() => setShowKey((v) => !v)}
          >
            <Icon name={showKey ? "eye-off" : "eye"} />
          </button>
        </div>
        <span className="hint">
          {t(lang, "provider.keyHint", {
            provider: PROVIDERS.find((p) => p.id === prov)?.label ?? "",
          })}
        </span>
      </div>
      <label className="check small">
        <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />{" "}
        {t(lang, "provider.ack", { provider: PROVIDERS.find((p) => p.id === prov)?.label ?? "" })}
      </label>
      <div className="kact">
        <button
          type="button"
          className="btn primary"
          disabled={busy}
          onClick={() => void activate()}
        >
          {busy ? (
            <>
              <Icon name="loader-circle" className="spin" />
              {t(lang, "provider.testing")}
            </>
          ) : (
            <>
              <Icon name="shield-check" size="sm" />
              {t(lang, "provider.testActivate")}
            </>
          )}
        </button>
        <button
          type="button"
          className="lnk small"
          style={{ color: "var(--ink-soft)", fontWeight: 600 }}
        >
          {t(lang, "provider.officialPricing")} <Icon name="external-link" size="sm" />
        </button>
      </div>
      <p className="tiny muted">
        {t(lang, "provider.testNote", {
          provider: PROVIDERS.find((p) => p.id === prov)?.label ?? "",
        })}
      </p>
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
                  }}
                >
                  <span className={`plogo ${p.cls}`}>
                    <ProviderLogo id={p.id} />
                  </span>
                  <span className="pn">
                    <b className={p.id === "anthropic" ? "sr" : undefined}>{p.label}</b>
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
        {kst === "ready" ? readyPanel() : connectPanel()}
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
