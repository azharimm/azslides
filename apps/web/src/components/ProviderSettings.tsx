import { useCallback, useEffect, useState } from "react";
import {
  type AiKeyPayload,
  type AiKeyStatus,
  apiActivateAiKey,
  apiForgetAiKey,
  apiGetAiKey,
  apiTestAiKey,
} from "../api.ts";
import { type StringKey, t } from "../i18n.ts";
import { useSession } from "../session.tsx";

const PROVIDERS = [
  { id: "openai", label: "OpenAI", short: "OA" },
  { id: "anthropic", label: "Anthropic", short: "AN" },
  { id: "google", label: "Google", short: "G" },
  { id: "deepseek", label: "DeepSeek", short: "DS" },
  { id: "workers-ai", label: "Workers AI", short: "CF" },
  { id: "openai-compatible", label: "OpenAI-compatible", short: "</>" },
] as const;

type ProviderId = (typeof PROVIDERS)[number]["id"];

const ERR_KEYS: Record<string, StringKey> = {
  rejected: "provider.err.rejected",
  billing: "provider.err.billing",
  model: "provider.err.model",
  rate: "provider.err.rate",
  timeout: "provider.err.timeout",
  expired: "provider.err.expired",
  invalid: "provider.err.invalid",
  config: "provider.err.config",
};

export function ProviderSettings() {
  const { lang } = useSession();
  const [status, setStatus] = useState<AiKeyStatus>({ active: false });
  const [selected, setSelected] = useState<ProviderId>("openai");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [accountId, setAccountId] = useState("");
  const [busy, setBusy] = useState<"test" | "activate" | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [showForget, setShowForget] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const s = await apiGetAiKey();
      setStatus(s);
      if (s.provider) setSelected(s.provider as ProviderId);
    } catch {
      setStatus({ active: false });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const payload = (): AiKeyPayload => ({
    provider: selected,
    apiKey,
    model: model.trim() || undefined,
    baseUrl: selected === "openai-compatible" ? baseUrl.trim() || undefined : undefined,
    accountId: selected === "workers-ai" ? accountId.trim() || undefined : undefined,
  });

  const errText = (e: unknown) => {
    const code = (e as { code?: string })?.code ?? "timeout";
    const key = ERR_KEYS[code] ?? "provider.err.timeout";
    return t(lang, key);
  };

  const test = async () => {
    setBusy("test");
    setNotice(null);
    try {
      await apiTestAiKey(payload());
      setNotice({ kind: "ok", text: t(lang, "provider.testOk") });
    } catch (e) {
      setNotice({ kind: "error", text: errText(e) });
    } finally {
      setBusy(null);
    }
  };

  const activate = async () => {
    setBusy("activate");
    setNotice(null);
    try {
      const s = await apiActivateAiKey(payload());
      setStatus(s);
      setApiKey("");
      setNotice({ kind: "ok", text: t(lang, "provider.testOk") });
    } catch (e) {
      setNotice({ kind: "error", text: errText(e) });
    } finally {
      setBusy(null);
    }
  };

  const forget = async () => {
    await apiForgetAiKey().catch(() => {});
    setShowForget(false);
    setApiKey("");
    setNotice(null);
    await refresh();
  };

  const needsModel =
    selected === "anthropic" || selected === "google" || selected === "openai-compatible";

  return (
    <section className="card p-6">
      <div className="flex items-center justify-between">
        <h2 className="font-extrabold">{t(lang, "provider.title")}</h2>
        {status.active ? (
          <span
            className="rounded-full px-3 py-1 text-xs font-bold"
            style={{ background: "var(--accent-soft)", color: "var(--accent-ink)" }}
          >
            {t(lang, "provider.active")} · {status.provider}
            {status.model ? ` · ${status.model}` : ""}
          </span>
        ) : null}
      </div>

      <div
        className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3"
        role="tablist"
        aria-label={t(lang, "provider.title")}
      >
        {PROVIDERS.map((p) => {
          const isActive = status.active && status.provider === p.id;
          const isSelected = selected === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setSelected(p.id)}
              className="rounded-xl p-3 text-left"
              style={{
                border: isSelected ? "2px solid var(--ink)" : "1px solid var(--line-strong)",
                background: "var(--card)",
              }}
            >
              <span className="flex items-center gap-2">
                <span
                  className="grid h-9 w-9 place-items-center rounded-lg text-xs font-extrabold"
                  style={{ background: "var(--accent-soft)", color: "var(--accent-ink)" }}
                >
                  {p.short}
                </span>
                <span className="font-bold text-sm">{p.label}</span>
              </span>
              <span
                className="mt-2 flex items-center gap-1.5 text-xs"
                style={{ color: "var(--ink-soft)" }}
              >
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ background: isActive ? "#16a34a" : "var(--line-strong)" }}
                />
                {isActive ? t(lang, "provider.saved") : t(lang, "provider.notSet")}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block sm:col-span-2">
          <span className="text-sm font-bold">{t(lang, "provider.keyLabel")}</span>
          <input
            type="password"
            className="field mt-1 w-full font-mono2"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            autoComplete="off"
            placeholder="sk-…"
          />
        </label>
        <label className="block">
          <span className="text-sm font-bold">{t(lang, "provider.modelLabel")}</span>
          <input
            className="field mt-1 w-full font-mono2"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder={needsModel ? "model-name" : t(lang, "provider.modelOptional")}
          />
        </label>
        {selected === "openai-compatible" ? (
          <label className="block">
            <span className="text-sm font-bold">{t(lang, "provider.baseUrlLabel")}</span>
            <input
              className="field mt-1 w-full font-mono2"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://example.com/v1"
            />
          </label>
        ) : null}
        {selected === "workers-ai" ? (
          <label className="block">
            <span className="text-sm font-bold">{t(lang, "provider.accountLabel")}</span>
            <input
              className="field mt-1 w-full font-mono2"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              placeholder="00000000000000000000000000000000"
            />
          </label>
        ) : null}
      </div>

      {notice ? (
        <p
          className="mt-4 rounded-xl p-3 text-sm font-semibold"
          role="status"
          style={{
            background: notice.kind === "ok" ? "var(--accent-soft)" : "var(--danger-soft)",
            color: notice.kind === "ok" ? "var(--accent-ink)" : "var(--danger)",
          }}
        >
          {notice.text}
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          className="btn-ghost"
          disabled={busy !== null || !apiKey}
          onClick={() => void test()}
        >
          {busy === "test" ? t(lang, "provider.testing") : t(lang, "provider.test")}
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={busy !== null || !apiKey}
          onClick={() => void activate()}
        >
          {busy === "activate" ? t(lang, "provider.saving") : t(lang, "provider.activate")}
        </button>
        {status.active ? (
          <button type="button" className="btn-danger" onClick={() => setShowForget(true)}>
            {t(lang, "provider.forget")}
          </button>
        ) : null}
      </div>

      <p className="mt-4 text-sm" style={{ color: "var(--ink-soft)" }}>
        {t(lang, "provider.keyNote")}
      </p>

      {showForget ? (
        <div
          className="mt-5 rounded-xl border-2 p-4"
          style={{ borderColor: "var(--danger)" }}
          role="alertdialog"
          aria-label={t(lang, "provider.forgetTitle")}
        >
          <h3 className="font-extrabold" style={{ color: "var(--danger)" }}>
            {t(lang, "provider.forgetTitle")}
          </h3>
          <p className="mt-1 text-sm" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "provider.forgetBody")}
          </p>
          <div className="mt-3 flex gap-3">
            <button type="button" className="btn-ghost" onClick={() => setShowForget(false)}>
              {t(lang, "provider.cancel")}
            </button>
            <button type="button" className="btn-danger" onClick={() => void forget()}>
              {t(lang, "provider.forget")}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
