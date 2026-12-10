import { useEffect, useState } from "react";
import { type AiUsage, apiGetUsage, apiListDecks, type DeckInfo, type DeckQuota } from "../api.ts";
import { type Lang, type StringKey, t } from "../i18n.ts";
import { useSession } from "../session.tsx";
import { Icon } from "./Icon.tsx";

function mib(bytes: number, lang: Lang): string {
  const v = bytes / (1024 * 1024);
  return v.toLocaleString(lang === "id" ? "id-ID" : "en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

const USES_AI: StringKey[] = ["usage.usesAi1", "usage.usesAi2", "usage.usesAi3", "usage.usesAi4"];
const ALWAYS_FREE: StringKey[] = ["usage.free1", "usage.free2", "usage.free3", "usage.free4"];

export function UsagePanel() {
  const { lang } = useSession();
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [decks, setDecks] = useState<DeckInfo[]>([]);
  const [quota, setQuota] = useState<DeckQuota | null>(null);

  useEffect(() => {
    apiGetUsage()
      .then(setUsage)
      .catch(() => setUsage(null));
    apiListDecks()
      .then((r) => {
        setDecks(r.decks);
        setQuota(r.quota);
      })
      .catch(() => {});
  }, []);

  if (!usage) {
    return (
      <section className="card pad">
        <p style={{ color: "var(--ink-soft)" }}>{t(lang, "common.loading")}</p>
      </section>
    );
  }

  const used = usage.creditStatus === "used";
  const deckCount = quota?.count ?? decks.length;
  const deckPct = Math.min(100, (deckCount / 20) * 100);
  const storageMiB = (quota?.bytes ?? 0) / (1024 * 1024);
  const storagePct = Math.min(100, storageMiB);

  return (
    <>
      <div className="ucards">
        <section className="card uc">
          <h3>
            <Icon name="sparkles" size="sm" /> {t(lang, "usage.freeTitle")}
          </h3>
          <div className="big">
            {used ? "0" : "1"} <small>/ 1 {t(lang, "usage.left")}</small>
          </div>
          <ol className="ledger">
            {used ? (
              <>
                <li>
                  <span className="d">
                    <Icon name="hourglass" size="sm" />
                  </span>
                  <div>
                    <b>{t(lang, "usage.reservedShort")}</b>
                    <div className="tiny muted">{usage.date}</div>
                  </div>
                </li>
                <li>
                  <span className="d ok">
                    <Icon name="check" size="sm" />
                  </span>
                  <div>
                    <b>{t(lang, "usage.used")}</b>
                    <div className="tiny muted">{usage.date}</div>
                  </div>
                </li>
              </>
            ) : (
              <li>
                <span className="d">
                  <Icon name="sparkles" size="sm" />
                </span>
                <div>
                  <b>{t(lang, "usage.availableShort")}</b>
                  <div className="tiny muted">{t(lang, "usage.availableNote")}</div>
                </div>
              </li>
            )}
          </ol>
        </section>

        <section className="card uc">
          <h3>
            <Icon name="layout-grid" size="sm" /> {t(lang, "usage.decksTitle")}
          </h3>
          <div className="big">
            {deckCount} <small>/ 20</small>
          </div>
          <div className={`bar${deckPct >= 90 ? " warn" : ""}`}>
            <i style={{ "--p": `${deckPct}%` } as React.CSSProperties} />
          </div>
          <p className="tiny muted">{t(lang, "usage.decksLimitNote")}</p>
        </section>

        <section className="card uc">
          <h3>
            <Icon name="hard-drive" size="sm" /> {t(lang, "usage.storageTitle")}
          </h3>
          <div className="big">
            {mib(quota?.bytes ?? 0, lang)} <small>/ 100 MiB</small>
          </div>
          <div className={`bar${storageMiB >= 90 ? " warn" : ""}`}>
            <i style={{ "--p": `${storagePct}%` } as React.CSSProperties} />
          </div>
          <div className="dsz">
            {decks.slice(0, 6).map((d) => (
              <div key={d.id}>
                <span
                  style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
                >
                  {d.title}
                </span>
                <span className="mono">{mib(d.sizeBytes, lang)} MiB</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="two">
        <section className="card cnts y">
          <h3>{t(lang, "usage.usesAiTitle")}</h3>
          <ul>
            {USES_AI.map((k) => (
              <li key={k}>
                <Icon name="sparkles" size="sm" />
                {t(lang, k)}
              </li>
            ))}
          </ul>
        </section>
        <section className="card cnts n">
          <h3>{t(lang, "usage.alwaysFreeTitle")}</h3>
          <ul>
            {ALWAYS_FREE.map((k) => (
              <li key={k}>
                <Icon name="circle-check" size="sm" />
                {t(lang, k)}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="note">
        <Icon name="gauge" />
        <div>{t(lang, "usage.hostedNote")}</div>
      </div>
    </>
  );
}
