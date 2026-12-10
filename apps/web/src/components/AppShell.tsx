import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { apiGetAiKey, apiGetUsage } from "../api.ts";
import { type Lang, type StringKey, t } from "../i18n.ts";
import { useSession } from "../session.tsx";
import { Icon } from "./Icon.tsx";
import { Wordmark } from "./Logo.tsx";
import { LangSwitch, ThemeToggle } from "./ThemeToggle.tsx";

type CreditState = "available" | "reserved" | "used" | "paused" | "selfhost";

const PROVIDER_LABELS: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  gemini: "Google",
  deepseek: "DeepSeek",
  "workers-ai": "Workers AI",
  cloudflare: "Workers AI",
  compat: "OpenAI-compatible",
  "openai-compatible": "OpenAI-compatible",
};

function initials(name: string | null | undefined, email: string): string {
  const fromName = (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  if (fromName) return fromName;
  return (email[0] ?? "A").toUpperCase();
}

function CreditCard({ state, lang }: { state: CreditState; lang: Lang }) {
  const COPY: Record<
    CreditState,
    {
      badge: StringKey;
      badgeCls: string;
      icon: "sparkles" | "hourglass" | "circle-check" | "clock" | "server";
      title: StringKey;
      body: StringKey;
      cta: boolean;
    }
  > = {
    available: {
      badge: "shell.creditAvailableBadge",
      badgeCls: "badge spark",
      icon: "sparkles" as const,
      title: "shell.creditAvailableTitle",
      body: "shell.creditAvailableBody",
      cta: false,
    },
    reserved: {
      badge: "shell.creditReservedBadge",
      badgeCls: "badge info",
      icon: "hourglass" as const,
      title: "shell.creditReservedTitle",
      body: "shell.creditReservedBody",
      cta: false,
    },
    used: {
      badge: "shell.creditUsedBadge",
      badgeCls: "badge",
      icon: "circle-check" as const,
      title: "shell.creditUsedTitle",
      body: "shell.creditUsedBody",
      cta: true,
    },
    paused: {
      badge: "shell.creditPausedBadge",
      badgeCls: "badge warn",
      icon: "clock" as const,
      title: "shell.creditPausedTitle",
      body: "shell.creditPausedBody",
      cta: true,
    },
    selfhost: {
      badge: "shell.creditSelfHostBadge",
      badgeCls: "badge",
      icon: "server" as const,
      title: "shell.creditSelfHostTitle",
      body: "shell.creditSelfHostBody",
      cta: true,
    },
  };
  const copy = COPY[state];
  return (
    <div className="credit">
      <div className="ct">
        <Icon name={copy.icon} size="sm" />
        <span>{t(lang, copy.title)}</span>
      </div>
      <div>
        <span className={copy.badgeCls}>{t(lang, copy.badge)}</span>
      </div>
      <div>{t(lang, copy.body)}</div>
      {copy.cta ? (
        <Link className="btn sm soft" to="/settings" search={{ tab: "provider" }}>
          <Icon name="key-round" size="sm" />
          {t(lang, "shell.useOwnKey")}
        </Link>
      ) : null}
    </div>
  );
}

/** App shell for signed-in pages (design shell.js AZ.side): sidebar on desktop,
 * bottom mnav on mobile. Page-level topbars/headings arrive in P4–P6. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, lang } = useSession();
  const pathname = useLocation({ select: (l) => l.pathname });
  const search = useLocation({ select: (l) => l.searchStr });
  const [creditState, setCreditState] = useState<CreditState>("available");
  const [keyLabel, setKeyLabel] = useState<string | null>(null);

  useEffect(() => {
    document.body.classList.add("has-mnav");
    return () => document.body.classList.remove("has-mnav");
  }, []);

  useEffect(() => {
    if (!user) return;
    let live = true;
    void apiGetUsage()
      .then((u) => {
        if (!live) return;
        if (u.selfHost) setCreditState("selfhost");
        else if (u.creditStatus === "available" && u.dailySpent >= u.dailyCap)
          setCreditState("paused");
        else setCreditState(u.creditStatus);
      })
      .catch(() => {});
    void apiGetAiKey()
      .then((k) => {
        if (!live) return;
        if (k.active) {
          const label = (k.provider && PROVIDER_LABELS[k.provider]) || "API key";
          setKeyLabel(`${label} · ${t(lang, "shell.keyActive")}`);
        }
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [user, lang]);

  if (!user) return <>{children}</>;

  const ownsTopbar =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/new");
  const tab = new URLSearchParams(search).get("tab");
  const act = pathname.startsWith("/dashboard")
    ? "decks"
    : pathname.startsWith("/settings")
      ? tab === "provider"
        ? "provider"
        : tab === "usage"
          ? "usage"
          : "settings"
      : "";

  const sideLink = (
    to: string,
    icon: Parameters<typeof Icon>[0]["name"],
    label: string,
    key: string,
    searchProps?: object,
  ) => (
    <Link
      key={key}
      to={to}
      {...(searchProps ?? {})}
      className={`slink${act === key ? " on" : ""}`}
      aria-current={act === key ? "page" : undefined}
    >
      <Icon name={icon} />
      <span>{label}</span>
    </Link>
  );

  return (
    <div className="app">
      <aside className="side">
        <Link className="brand" to="/" aria-label="AzSlides">
          <Wordmark />
        </Link>
        <Link className="btn primary" to="/new" style={{ margin: "0 4px 12px" }}>
          <Icon name="plus" size="sm" />
          {t(lang, "nav.create")}
        </Link>
        {sideLink("/dashboard", "layout-grid", t(lang, "shell.decks"), "decks")}
        {sideLink("/settings", "key-round", t(lang, "shell.provider"), "provider", {
          search: { tab: "provider" },
        })}
        {sideLink("/settings", "gauge", t(lang, "shell.usage"), "usage", {
          search: { tab: "usage" },
        })}
        {sideLink("/settings", "settings", t(lang, "shell.settings"), "settings", {
          search: { tab: "account" },
        })}
        <div className="side-sep" />
        <span className="slink soon" aria-disabled="true" title={t(lang, "shell.selfHostGuide")}>
          <Icon name="server" />
          <span>{t(lang, "shell.selfHostGuide")}</span>
          <small className="soon-b">{t(lang, "shell.comingSoon")}</small>
        </span>
        <div className="side-foot">
          <CreditCard state={creditState} lang={lang} />
          <div style={{ display: "flex", gap: 6, alignItems: "center", padding: "0 4px" }}>
            {keyLabel ? (
              <Link
                className="badge ok"
                to="/settings"
                search={{ tab: "provider" }}
                style={{ textDecoration: "none" }}
              >
                <Icon name="key-round" size="sm" />
                {keyLabel}
              </Link>
            ) : (
              <Link
                className="badge"
                to="/settings"
                search={{ tab: "provider" }}
                style={{ textDecoration: "none" }}
              >
                <Icon name="key-round" size="sm" />
                {t(lang, "shell.keyNone")}
              </Link>
            )}
          </div>
          <div className="usr">
            <span className="av">{initials(user.name, user.email)}</span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>{user.name ?? user.email}</div>
              <div
                className="tiny muted"
                style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
              >
                {user.email}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, padding: "0 4px" }}>
            <LangSwitch />
            <ThemeToggle />
          </div>
        </div>
      </aside>
      <div className="main">
        {ownsTopbar ? null : (
          <div className="topbar mbar">
            <Link className="brand" to="/" aria-label="AzSlides">
              <Wordmark />
            </Link>
            <div className="tb-r">
              <LangSwitch />
              <ThemeToggle showLabel={false} />
            </div>
          </div>
        )}
        {children}
      </div>
      <nav className="mnav" aria-label="AzSlides">
        <Link to="/dashboard" className={act === "decks" ? "on" : undefined}>
          <Icon name="layout-grid" /> <span>{t(lang, "shell.decks")}</span>
        </Link>
        <Link to="/new" className={pathname.startsWith("/new") ? "on" : undefined}>
          <Icon name="plus" /> <span>{t(lang, "shell.new")}</span>
        </Link>
        <Link
          to="/settings"
          search={{ tab: "provider" }}
          className={act === "provider" ? "on" : undefined}
        >
          <Icon name="key-round" /> <span>{t(lang, "shell.aiKey")}</span>
        </Link>
        <Link
          to="/settings"
          search={{ tab: "account" }}
          className={act === "settings" ? "on" : undefined}
        >
          <Icon name="settings" /> <span>{t(lang, "shell.settings")}</span>
        </Link>
      </nav>
    </div>
  );
}
