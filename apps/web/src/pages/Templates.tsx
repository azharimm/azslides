import { Link } from "@tanstack/react-router";
import { SlidePreview } from "../components/SlidePreview.tsx";
import { SHOWCASE, TEMPLATE_NAMES, TEMPLATE_ORDER } from "../examples.ts";
import { t } from "../i18n.ts";
import { useSession } from "../session.tsx";

export function TemplatesPage() {
  const { lang } = useSession();
  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="text-3xl font-extrabold">{t(lang, "templates.title")}</h1>
      <p className="mt-2 max-w-3xl" style={{ color: "var(--ink-soft)" }}>
        {t(lang, "templates.subtitle")}
      </p>
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {TEMPLATE_ORDER.map((id) => (
          <article className="card p-4" key={id}>
            <div className="grid gap-3">
              <SlidePreview slide={SHOWCASE[id].cover} theme={id} />
              <SlidePreview slide={SHOWCASE[id].body} theme={id} n={2} total={6} />
            </div>
            <div className="mt-4 flex items-center justify-between">
              <h2 className="text-lg font-extrabold">{TEMPLATE_NAMES[id][lang]}</h2>
              <Link to="/auth" className="btn-primary !py-2 text-sm">
                {t(lang, "templates.use")}
              </Link>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
