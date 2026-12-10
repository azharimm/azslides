import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { apiPatchSettings } from "../api.ts";
import { type Lang, t } from "../i18n.ts";
import { useSession } from "../session.tsx";

const PROVIDERS = ["OpenAI", "Anthropic", "Google", "DeepSeek", "Workers AI", "OpenAI-compatible"];

export function OnboardingPage() {
  const { lang, setLang, deckLang, setDeckLang, user, setUser } = useSession();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);

  const persist = async (done: boolean) => {
    if (!user) return;
    try {
      const { user: updated } = await apiPatchSettings({
        uiLang: lang,
        deckLang,
        onboardingDone: done,
      });
      setUser(updated);
    } catch {
      // Local-only prefs are already saved; finish navigation regardless.
    }
  };

  const next = () => {
    if (step < 2) setStep(step + 1);
  };
  const finish = async () => {
    await persist(true);
    await navigate({ to: "/dashboard" });
  };

  const langSelect = (value: Lang, onChange: (l: Lang) => void, label: string) => (
    <label className="block">
      <span className="text-sm font-bold">{label}</span>
      <select
        className="field mt-1 w-full"
        value={value}
        onChange={(e) => onChange(e.target.value as Lang)}
      >
        <option value="en">English</option>
        <option value="id">Bahasa Indonesia</option>
      </select>
    </label>
  );

  return (
    <div className="mx-auto max-w-xl px-4 py-14">
      <p className="font-mono2 text-sm" style={{ color: "var(--ink-soft)" }}>
        {t(lang, "onboarding.stepOf", { n: step + 1 })}
      </p>
      <div className="mt-2 flex gap-2" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="h-1.5 flex-1 rounded-full"
            style={{ background: i <= step ? "var(--accent)" : "var(--line-strong)" }}
          />
        ))}
      </div>

      <div className="card mt-6 p-7">
        {step === 0 ? (
          <>
            <h1 className="text-2xl font-extrabold">{t(lang, "onboarding.langTitle")}</h1>
            <p className="mt-2" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "onboarding.langBody")}
            </p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {langSelect(lang, setLang, t(lang, "lang.ui"))}
              {langSelect(deckLang, setDeckLang, t(lang, "lang.deck"))}
            </div>
          </>
        ) : step === 1 ? (
          <>
            <h1 className="text-2xl font-extrabold">{t(lang, "onboarding.providerTitle")}</h1>
            <p className="mt-2" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "onboarding.providerBody")}
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {PROVIDERS.map((p) => (
                <span
                  key={p}
                  className="rounded-full px-3 py-1 text-sm font-semibold"
                  style={{ background: "var(--accent-soft)", color: "var(--accent-ink)" }}
                >
                  {p}
                </span>
              ))}
            </div>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-extrabold">{t(lang, "onboarding.readyTitle")}</h1>
            <p className="mt-2" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "onboarding.readyBody")}
            </p>
          </>
        )}

        <div className="mt-7 flex items-center gap-3">
          {step > 0 ? (
            <button type="button" className="btn-ghost" onClick={() => setStep(step - 1)}>
              {t(lang, "onboarding.back")}
            </button>
          ) : (
            <button type="button" className="btn-ghost" onClick={() => void finish()}>
              {t(lang, "onboarding.skip")}
            </button>
          )}
          <span className="ml-auto flex gap-3">
            {step < 2 ? (
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  await persist(false);
                  next();
                }}
              >
                {step === 0 ? t(lang, "onboarding.save") : t(lang, "onboarding.next")}
              </button>
            ) : user ? (
              <button type="button" className="btn-primary" onClick={() => void finish()}>
                {t(lang, "onboarding.finish")}
              </button>
            ) : (
              <Link to="/auth" className="btn-primary">
                {t(lang, "nav.signIn")}
              </Link>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}
