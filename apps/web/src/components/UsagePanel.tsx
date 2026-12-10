import { useEffect, useState } from "react";
import { type AiUsage, apiGetUsage } from "../api.ts";
import { t } from "../i18n.ts";
import { useSession } from "../session.tsx";

export function UsagePanel() {
  const { lang } = useSession();
  const [usage, setUsage] = useState<AiUsage | null>(null);

  useEffect(() => {
    apiGetUsage()
      .then(setUsage)
      .catch(() => setUsage(null));
  }, []);

  if (!usage) {
    return (
      <section className="card p-6">
        <p style={{ color: "var(--ink-soft)" }}>{t(lang, "common.loading")}</p>
      </section>
    );
  }

  const pct =
    usage.dailyCap > 0 ? Math.min(100, Math.round((usage.dailySpent / usage.dailyCap) * 100)) : 0;
  const creditKey =
    usage.creditStatus === "available"
      ? "usage.available"
      : usage.creditStatus === "reserved"
        ? "usage.reserved"
        : "usage.used";

  return (
    <section className="card p-6">
      <h2 className="font-extrabold">{t(lang, "usage.title")}</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-sm font-bold" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "usage.credit")}
          </p>
          <p
            className="mt-1 inline-block rounded-full px-3 py-1 text-sm font-bold"
            style={{ background: "var(--spark-soft)", color: "var(--ink)" }}
          >
            {t(lang, creditKey)}
          </p>
        </div>
        <div>
          <p className="text-sm font-bold" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "usage.daily")} · <span className="font-mono2">{usage.date}</span>
          </p>
          <p className="mt-1 font-mono2 font-bold">
            {t(lang, "usage.spent", { spent: usage.dailySpent, cap: usage.dailyCap })}
          </p>
          <div
            className="mt-2 h-2 rounded-full"
            style={{ background: "var(--line)" }}
            aria-hidden="true"
          >
            <div
              className="h-2 rounded-full"
              style={{ width: `${pct}%`, background: "var(--accent)" }}
            />
          </div>
        </div>
      </div>
      <p className="mt-4 text-sm" style={{ color: "var(--ink-soft)" }}>
        {t(lang, "usage.note")}
      </p>
    </section>
  );
}
