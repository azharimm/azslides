import { Link } from "@tanstack/react-router";
import {
  CheckCircle2,
  CircleCheck,
  FileText,
  KeyRound,
  Presentation,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { SlidePreview } from "../components/SlidePreview.tsx";
import { SHOWCASE, TEMPLATE_ORDER } from "../examples.ts";
import { t } from "../i18n.ts";
import { useSession } from "../session.tsx";

export function LandingPage() {
  const { lang, user } = useSession();
  const faqs: [string, string][] = [
    [t(lang, "landing.faqKeyQ"), t(lang, "landing.faqKeyA")],
    [t(lang, "landing.faqPptxQ"), t(lang, "landing.faqPptxA")],
    [t(lang, "landing.faqProvidersQ"), t(lang, "landing.faqProvidersA")],
  ];
  return (
    <div>
      <section className="hero">
        <div className="hero-bg" aria-hidden="true">
          <div className="glow g1" />
          <div className="glow g2" />
          <div className="dots" />
        </div>
        <div className="mx-auto max-w-[1200px] px-4 sm:px-7 hero-in">
          <div>
            <span className="eyebrow">
              <Sparkles size={16} />
              {t(lang, "landing.eyebrow")}
            </span>
            <h1 className="h1-display">
              {t(lang, "landing.heroTitleLead")} <em>{t(lang, "landing.heroTitleEm")}</em>
            </h1>
            <p className="lead">{t(lang, "landing.subtitle")}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              {user ? (
                <Link to="/new" className="btn-primary lg">
                  <Sparkles size={18} /> {t(lang, "landing.ctaCreate")}
                </Link>
              ) : (
                <Link to="/auth" className="btn-primary lg">
                  <Sparkles size={18} /> {t(lang, "landing.ctaCreate")}
                </Link>
              )}
              <a href="#examples" className="btn-ghost lg">
                <Presentation size={18} /> {t(lang, "landing.ctaTemplates")}
              </a>
            </div>
            <ul className="policy" aria-label={t(lang, "landing.note")}>
              <li className="policy-row">
                <span className="pi spark">
                  <Sparkles size={17} />
                </span>
                <span>
                  <b>{t(lang, "landing.policy1T")}</b>
                  <small>{t(lang, "landing.policy1B")}</small>
                </span>
              </li>
              <li className="policy-row">
                <span className="pi">
                  <KeyRound size={17} />
                </span>
                <span>
                  <b>{t(lang, "landing.policy2T")}</b>
                  <small>{t(lang, "landing.policy2B")}</small>
                </span>
              </li>
              <li className="policy-row">
                <span className="pi ok">
                  <CircleCheck size={17} />
                </span>
                <span>
                  <b>{t(lang, "landing.policy3T")}</b>
                  <small>{t(lang, "landing.policy3B")}</small>
                </span>
              </li>
            </ul>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="float" style={{ left: -8, top: -18 }}>
              <FileText size={18} style={{ color: "var(--accent)" }} />
              <span>
                <b className="font-mono2" style={{ fontSize: 12 }}>
                  deck.pptx
                </b>
                <small>{t(lang, "landing.heroFileSub")}</small>
              </span>
            </div>
            <div className="studio">
              <div className="st-bar">
                <i />
                <i />
                <i />
                <span className="mono">azslides.app/new</span>
                <span className="st-stage">
                  <CheckCircle2 size={14} /> {t(lang, "landing.heroDone")}
                </span>
              </div>
              <div className="st-body">
                <div className="st-left">
                  <div className="st-lbl">
                    <FileText size={14} /> {t(lang, "landing.eyebrow")}
                  </div>
                  <p className="st-notes">
                    {t(lang, "landing.heroNotes")}
                    <span className="caret" />
                  </p>
                  <div className="st-chips">
                    <span className="st-chip font-mono2">ID</span>
                    <span className="st-chip">Technical</span>
                    <span className="st-chip">8 slides</span>
                  </div>
                </div>
                <div className="st-right">
                  <SlidePreview slide={SHOWCASE.technical.body} theme="technical" />
                  <div className="st-thumbs">
                    <SlidePreview slide={SHOWCASE.technical.cover} theme="technical" />
                    <SlidePreview slide={SHOWCASE.minimal.cover} theme="minimal" />
                    <SlidePreview slide={SHOWCASE.editorial.cover} theme="editorial" />
                    <SlidePreview slide={SHOWCASE.pitch.cover} theme="pitch" />
                  </div>
                </div>
              </div>
            </div>
            <div className="float" style={{ right: -6, bottom: 54, animationDelay: "1.2s" }}>
              <Presentation size={18} style={{ color: "var(--danger)" }} />
              <span>
                <b>PPTX</b>
                <small>{t(lang, "landing.heroPptxSub")}</small>
              </span>
            </div>
            <div className="float" style={{ left: 18, bottom: -16, animationDelay: "2.1s" }}>
              <ShieldCheck size={18} style={{ color: "var(--ok)" }} />
              <span>
                <b style={{ fontSize: 12.5 }}>{t(lang, "landing.heroKeyBadge")}</b>
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1200px] px-4 sm:px-7">
        <section className="py-10" id="how">
          <h2 className="text-2xl font-extrabold">{t(lang, "landing.howTitle")}</h2>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            {[
              [t(lang, "landing.step1Title"), t(lang, "landing.step1Body")],
              [t(lang, "landing.step2Title"), t(lang, "landing.step2Body")],
              [t(lang, "landing.step3Title"), t(lang, "landing.step3Body")],
            ].map(([title, body], i) => (
              <article className="card p-5" key={title}>
                <p className="font-mono2 font-bold" style={{ color: "var(--spark)" }}>
                  0{i + 1}
                </p>
                <h3 className="mt-2 font-bold text-lg">{title}</h3>
                <p className="mt-1" style={{ color: "var(--ink-soft)" }}>
                  {body}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section className="py-10 scroll-mt-20" id="examples">
          <h2 className="text-2xl font-extrabold">{t(lang, "landing.templatesTitle")}</h2>
          <p className="mt-2 max-w-3xl" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "landing.templatesBody")}
          </p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TEMPLATE_ORDER.slice(0, 3).map((id) => (
              <SlidePreview key={id} slide={SHOWCASE[id].cover} theme={id} />
            ))}
            {TEMPLATE_ORDER.slice(3).map((id) => (
              <SlidePreview key={id} slide={SHOWCASE[id].cover} theme={id} />
            ))}
            <Link to="/templates" className="card p-5 grid place-items-center font-bold">
              {t(lang, "landing.ctaTemplates")} →
            </Link>
          </div>
        </section>

        <section className="py-10 grid gap-4 md:grid-cols-3 scroll-mt-20" id="cost">
          <article className="card p-6">
            <Wallet style={{ color: "var(--spark)" }} />
            <h2 className="mt-2 text-xl font-extrabold">{t(lang, "landing.costTitle")}</h2>
            <p className="mt-2" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "landing.costBody")}
            </p>
          </article>
          <article className="card p-6">
            <KeyRound style={{ color: "var(--accent)" }} />
            <h2 className="mt-2 text-xl font-extrabold">{t(lang, "landing.keyTitle")}</h2>
            <p className="mt-2" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "landing.keyBody")}
            </p>
          </article>
          <article className="card p-6 scroll-mt-20" id="privacy">
            <ShieldCheck style={{ color: "var(--ok)" }} />
            <h2 className="mt-2 text-xl font-extrabold">{t(lang, "landing.privacyTitle")}</h2>
            <p className="mt-2" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "landing.privacyBody")}
            </p>
          </article>
        </section>

        <section className="py-10">
          <h2 className="text-2xl font-extrabold">{t(lang, "landing.faqTitle")}</h2>
          <div className="mt-4 grid gap-3">
            {faqs.map(([q, a]) => (
              <details className="card p-4" key={q}>
                <summary className="font-bold cursor-pointer">{q}</summary>
                <p className="mt-2" style={{ color: "var(--ink-soft)" }}>
                  {a}
                </p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
