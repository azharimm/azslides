import { Link } from "@tanstack/react-router";
import { ArrowRight, KeyRound, Wallet } from "lucide-react";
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
    <div className="mx-auto max-w-6xl px-4">
      <section className="py-14 grid gap-10 lg:grid-cols-2 items-center">
        <div>
          <p
            className="font-mono2 text-sm font-semibold uppercase tracking-wider"
            style={{ color: "var(--accent)" }}
          >
            {t(lang, "landing.eyebrow")}
          </p>
          <h1 className="mt-3 text-4xl md:text-5xl font-extrabold leading-tight">
            {t(lang, "landing.title")}
          </h1>
          <p className="mt-4 text-lg" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "landing.subtitle")}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {user ? (
              <Link to="/new" className="btn-primary">
                {t(lang, "landing.ctaCreate")} <ArrowRight size={18} />
              </Link>
            ) : (
              <Link to="/auth" className="btn-primary">
                {t(lang, "landing.ctaCreate")} <ArrowRight size={18} />
              </Link>
            )}
            <Link to="/templates" className="btn-ghost">
              {t(lang, "landing.ctaTemplates")}
            </Link>
          </div>
          <p className="mt-4 text-sm" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "landing.note")}
          </p>
        </div>
        <div className="card p-3 shadow-lg rotate-1">
          <SlidePreview slide={SHOWCASE.technical.cover} theme="technical" />
        </div>
      </section>

      <section className="py-10">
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

      <section className="py-10">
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

      <section className="py-10 grid gap-4 md:grid-cols-2">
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
  );
}
