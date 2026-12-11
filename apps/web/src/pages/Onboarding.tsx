import { useNavigate } from "@tanstack/react-router";
import { Fragment, useEffect, useState } from "react";
import { apiPatchSettings } from "../api.ts";
import { Icon } from "../components/Icon.tsx";
import { SlidePreview } from "../components/SlidePreview.tsx";
import { AUTH_EN_SLIDES, AUTH_ID_SLIDES } from "../examples.ts";
import { type Lang, t } from "../i18n.ts";
import { useSession } from "../session.tsx";

type AiChoice = "free" | "key";

export function OnboardingPage() {
  const { lang, setLang, deckLang, setDeckLang, user, authReady, setUser } = useSession();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [ai, setAi] = useState<AiChoice>("free");
  const [busy, setBusy] = useState(false);

  const browserL: Lang = (navigator.language || "en").toLowerCase().startsWith("id") ? "id" : "en";

  useEffect(() => {
    if (authReady && !user) {
      void navigate({ to: "/auth", replace: true });
    }
  }, [authReady, user, navigate]);

  const persist = async (done: boolean): Promise<boolean> => {
    if (!user) return false;
    try {
      const { user: updated } = await apiPatchSettings({
        uiLang: lang,
        deckLang,
        onboardingDone: done,
      });
      setUser(updated);
      return true;
    } catch (err) {
      if (err && typeof err === "object" && "status" in err && err.status === 401) {
        setUser(null);
        await navigate({ to: "/auth", replace: true });
        return false;
      }
      // Local-only prefs are already saved; finish navigation on transient non-auth errors.
      return true;
    }
  };

  const chooseLang = (l: Lang) => {
    setLang(l);
    // New decks start with the interface language (design onboarding step 2).
    setDeckLang(l);
  };

  const next = async () => {
    if (step < 3) {
      const ok = await persist(false);
      if (!ok) return;
      setStep(step + 1);
      return;
    }
    setBusy(true);
    const ok = await persist(true);
    if (!ok) {
      setBusy(false);
      return;
    }
    await navigate(
      ai === "key" ? { to: "/settings", search: { tab: "provider" } } : { to: "/new" },
    );
  };

  const skip = async () => {
    setBusy(true);
    const ok = await persist(true);
    if (!ok) {
      setBusy(false);
      return;
    }
    await navigate({ to: "/dashboard" });
  };

  if (!authReady || !user) {
    return (
      <main className="ob" id="main">
        <div className="ob-card card" id="ob" aria-live="polite">
          <p className="muted">{t(lang, "common.loading")}</p>
        </div>
      </main>
    );
  }

  const steps = (
    <div className="steps">
      {[t(lang, "onb.stepInterface"), t(lang, "onb.stepLang"), t(lang, "onb.stepAi")].map(
        (label, i) => (
          <Fragment key={label}>
            {i ? <span className="step-sep" /> : null}
            <span className={`step ${i + 1 === step ? "on" : i + 1 < step ? "done" : ""}`}>
              <span className="n">{i + 1 < step ? <Icon name="check" size="sm" /> : i + 1}</span>
              <span className="t">{label}</span>
            </span>
          </Fragment>
        ),
      )}
    </div>
  );

  const deckSlide = (lang === "en" ? AUTH_ID_SLIDES : AUTH_EN_SLIDES)[1];

  const body =
    step === 1 ? (
      <>
        <h1>{t(lang, "onb.step1Title")}</h1>
        <p className="muted">{t(lang, "onb.step1Body")}</p>
        <div className="opts">
          {(["en", "id"] as Lang[]).map((l) => (
            <button
              key={l}
              type="button"
              className="opt"
              aria-pressed={lang === l}
              onClick={() => chooseLang(l)}
            >
              <span className="ok">
                <Icon name="check" />
              </span>
              <span className="big">{l.toUpperCase()}</span>
              <b>{l === "en" ? "English" : "Bahasa Indonesia"}</b>
              <small>
                {t(lang, l === "en" ? "onb.interfaceEn" : "onb.interfaceId")}
                {l === browserL ? ` · ${t(lang, "onb.fromBrowser")}` : ""}
              </small>
            </button>
          ))}
        </div>
      </>
    ) : step === 2 ? (
      <>
        <h1>{t(lang, "onb.step2Title")}</h1>
        <p className="muted">{t(lang, "onb.step2Body")}</p>
        <div className="pair">
          <div className="pc">
            <div className="t">
              <Icon name="languages" /> {t(lang, "onb.interface")} ·{" "}
              <span className="badge lang">{lang.toUpperCase()}</span>
            </div>
            <div className="mock-ui">
              <span>{t(lang, "onb.present")}</span>
              <span>{t(lang, "onb.export")}</span>
              <span>{t(lang, "onb.saved")}</span>
            </div>
          </div>
          <div className="pc">
            <div className="t">
              <Icon name="presentation" /> {t(lang, "onb.presentation")} ·{" "}
              <span className="badge lang">{lang === "en" ? "ID" : "EN"}</span>
            </div>
            <SlidePreview frame slide={deckSlide} theme="minimal" n={2} total={8} />
          </div>
        </div>
        <div className="note info" style={{ marginTop: 16 }}>
          <Icon name="info" />
          <div>{t(lang, "onb.step2Note")}</div>
        </div>
      </>
    ) : (
      <>
        <h1>{t(lang, "onb.step3Title")}</h1>
        <p className="muted">{t(lang, "onb.step3Body")}</p>
        <div className="opts">
          <button
            type="button"
            className="opt"
            aria-pressed={ai === "free"}
            onClick={() => setAi("free")}
          >
            <span className="ok">
              <Icon name="check" />
            </span>
            <span
              className="pi"
              style={{
                background: "var(--spark-soft)",
                color: "var(--spark)",
                width: 40,
                height: 40,
              }}
            >
              <Icon name="sparkles" />
            </span>
            <b>{t(lang, "onb.freeTitle")}</b>
            <small>{t(lang, "onb.freeBody")}</small>
          </button>
          <button
            type="button"
            className="opt"
            aria-pressed={ai === "key"}
            onClick={() => setAi("key")}
          >
            <span className="ok">
              <Icon name="check" />
            </span>
            <span
              className="pi"
              style={{
                background: "var(--accent-soft)",
                color: "var(--accent)",
                width: 40,
                height: 40,
              }}
            >
              <Icon name="key-round" />
            </span>
            <b>{t(lang, "onb.keyTitle")}</b>
            <small>{t(lang, "onb.keyBody")}</small>
          </button>
        </div>
        <div className="note" style={{ marginTop: 16 }}>
          <Icon name="circle-check" />
          <div>{t(lang, "onb.step3Note")}</div>
        </div>
      </>
    );

  const nextLabel =
    step < 3
      ? t(lang, "onboarding.next")
      : ai === "key"
        ? t(lang, "onb.addKey")
        : t(lang, "onb.createFirst");

  return (
    <main className="ob" id="main">
      <div className="ob-card card" id="ob" aria-live="polite">
        {steps}
        <div className="ob-body">{body}</div>
        <div className="ob-ft">
          {step > 1 ? (
            <button
              type="button"
              className="btn ghost"
              disabled={busy}
              onClick={() => setStep(step - 1)}
            >
              <Icon name="arrow-left" />
              {t(lang, "onboarding.back")}
            </button>
          ) : (
            <button type="button" className="btn ghost" disabled={busy} onClick={() => void skip()}>
              {t(lang, "onboarding.skip")}
            </button>
          )}
          <button type="button" className="btn primary" disabled={busy} onClick={() => void next()}>
            {nextLabel}
            <Icon name="arrow-right" />
          </button>
        </div>
      </div>
    </main>
  );
}
