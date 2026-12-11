import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { apiDeleteAccount, apiLogout, apiLogoutAll } from "../api.ts";
import { AppTopbar } from "../components/AppTopbar.tsx";
import { Icon, type IconName } from "../components/Icon.tsx";
import { Modal } from "../components/Modal.tsx";
import { ProviderSettings } from "../components/ProviderSettings.tsx";
import { UsagePanel } from "../components/UsagePanel.tsx";
import { type Lang, type StringKey, t } from "../i18n.ts";
import { type UiTheme, useSession } from "../session.tsx";

type Tab = "provider" | "usage" | "account" | "privacy";

const TABS: { id: Tab; icon: IconName; key: StringKey }[] = [
  { id: "provider", icon: "key-round", key: "shell.provider" },
  { id: "usage", icon: "gauge", key: "shell.usage" },
  { id: "account", icon: "user", key: "settings.account" },
  { id: "privacy", icon: "shield-check", key: "settings.privacyTab" },
];

const RETENTION: { label: StringKey; value: StringKey }[] = [
  { label: "settings.ret1", value: "settings.ret1v" },
  { label: "settings.ret2", value: "settings.ret2v" },
  { label: "settings.ret3", value: "settings.ret3v" },
  { label: "settings.ret4", value: "settings.ret4v" },
  { label: "settings.ret5", value: "settings.ret5v" },
  { label: "settings.ret6", value: "settings.ret6v" },
  { label: "settings.ret7", value: "settings.ret7v" },
];

function parseTab(searchStr: string): Tab {
  const tabParam = new URLSearchParams(searchStr).get("tab");
  return tabParam === "provider" || tabParam === "usage" || tabParam === "privacy"
    ? tabParam
    : "account";
}

export function SettingsPage() {
  const { lang, setLang, theme, setTheme, user, authReady, setUser } = useSession();
  const navigate = useNavigate();
  const searchStr = useLocation({ select: (l) => l.searchStr });
  const [tab, setTab] = useState<Tab>(() => parseTab(searchStr));
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const confirmWord = lang === "id" ? "HAPUS" : "DELETE";

  useEffect(() => {
    setTab(parseTab(searchStr));
  }, [searchStr]);

  if (!authReady) {
    return (
      <div className="content">
        <p className="muted">{t(lang, "common.loading")}</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="content">
        <p className="card pad">
          {t(lang, "settings.signInPrompt")}{" "}
          <Link to="/auth" className="font-bold" style={{ color: "var(--accent-ink)" }}>
            {t(lang, "nav.signIn")} →
          </Link>
        </p>
      </div>
    );
  }

  const selectTab = (value: Tab) => {
    setTab(value);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", value);
    window.history.replaceState(null, "", url);
  };

  const signOut = async () => {
    await apiLogout().catch(() => {});
    setUser(null);
    await navigate({ to: "/" });
  };

  const signOutEverywhere = async () => {
    await apiLogoutAll().catch(() => {});
    setUser(null);
    await navigate({ to: "/" });
  };

  const doDelete = async () => {
    setDeleteBusy(true);
    try {
      await apiDeleteAccount(confirmText);
      setUser(null);
      await navigate({ to: "/" });
    } catch {
      setDeleteBusy(false);
    }
  };

  const langBtn = (value: Lang, current: Lang, onPick: (l: Lang) => void, label: string) => (
    <button type="button" className={current === value ? "on" : ""} onClick={() => onPick(value)}>
      {label}
    </button>
  );

  const themeBtn = (value: UiTheme, icon: IconName, label: string) => (
    <button
      type="button"
      className={theme === value ? "on" : ""}
      aria-pressed={theme === value}
      onClick={() => setTheme(value)}
    >
      <Icon name={icon} size="sm" />
      {label}
    </button>
  );

  const accountPane = (
    <>
      <section className="card acc">
        <div className="arow">
          <div className="k">
            {t(lang, "settings.googleAccount")}
            <small>{t(lang, "settings.acctSub")}</small>
          </div>
          <div className="gacc">
            <img src="/brand/providers/google-g.svg" alt="" width={18} height={18} />
            <span>{user.email}</span>
          </div>
          <span className="tiny muted">{t(lang, "settings.managedGoogle")}</span>
        </div>

        <div className="arow">
          <div className="k">
            {t(lang, "lang.ui")}
            <small>{t(lang, "settings.langSub")}</small>
          </div>
          <div>
            <div className="seg" id="uiL">
              {langBtn("en", lang, setLang, "English")}
              {langBtn("id", lang, setLang, "Bahasa Indonesia")}
            </div>
            <div className="tiny muted" style={{ marginTop: 6 }}>
              {t(lang, "settings.langNote")}
            </div>
          </div>
          <span />
        </div>

        <div className="arow">
          <div className="k">
            {t(lang, "settings.theme")}
            <small>{t(lang, "settings.themeSub")}</small>
          </div>
          <div>
            <div className="seg" id="uiTheme">
              {themeBtn("light", "sun", t(lang, "nav.themeLight"))}
              {themeBtn("dark", "moon", t(lang, "nav.themeDark"))}
              {themeBtn("system", "sun-moon", t(lang, "nav.themeSystem"))}
            </div>
            <div className="tiny muted" style={{ marginTop: 6 }}>
              {t(lang, "settings.themeNote")}
            </div>
          </div>
          <span />
        </div>

        <div className="arow">
          <div className="k">
            {t(lang, "settings.sessions")}
            <small>{t(lang, "settings.sessionsSub")}</small>
          </div>
          <div className="small muted">{t(lang, "settings.thisDevice")}</div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn sm" onClick={() => void signOut()}>
              <Icon name="log-out" size="sm" />
              {t(lang, "nav.signOut")}
            </button>
            <button type="button" className="btn sm ghost" onClick={() => void signOutEverywhere()}>
              {t(lang, "settings.signOutEverywhere")}
            </button>
          </div>
        </div>
      </section>

      <section className="card acc danger-z">
        <div className="arow">
          <div className="k" style={{ color: "var(--danger)" }}>
            {t(lang, "settings.deleteTitle")}
            <small>{t(lang, "settings.deleteAccountSub")}</small>
          </div>
          <div className="small muted">{t(lang, "settings.deleteAccountBody")}</div>
          <button type="button" className="btn sm danger" onClick={() => setDeleteOpen(true)}>
            <Icon name="trash-2" size="sm" />
            {t(lang, "settings.deleteButton")}
          </button>
        </div>
      </section>
    </>
  );

  const dataPane = (
    <>
      <section className="card" style={{ overflow: "hidden" }}>
        <table className="rtab">
          <thead>
            <tr>
              <th>{t(lang, "settings.what")}</th>
              <th>{t(lang, "settings.howLong")}</th>
            </tr>
          </thead>
          <tbody>
            {RETENTION.map((r) => (
              <tr key={r.label}>
                <td>{t(lang, r.label)}</td>
                <td>{t(lang, r.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <div className="note">
        <Icon name="server" />
        <div>{t(lang, "settings.dataSelfHost")}</div>
      </div>
      <div className="note info">
        <Icon name="scan-text" />
        <div>{t(lang, "settings.dataNoChat")}</div>
      </div>
    </>
  );

  return (
    <>
      <AppTopbar titleKey="nav.settings" />
      <div className="content">
        <nav className="tabs" aria-label={t(lang, "settings.sections")}>
          {TABS.map((tb) => (
            <button
              key={tb.id}
              type="button"
              className={`tab${tab === tb.id ? " on" : ""}`}
              aria-current={tab === tb.id ? "page" : undefined}
              onClick={() => selectTab(tb.id)}
            >
              <Icon name={tb.icon} />
              {t(lang, tb.key)}
            </button>
          ))}
        </nav>
        <div className="pane">
          {tab === "provider" ? (
            <ProviderSettings />
          ) : tab === "usage" ? (
            <UsagePanel />
          ) : tab === "account" ? (
            accountPane
          ) : (
            dataPane
          )}
        </div>
      </div>

      {deleteOpen ? (
        <Modal
          onClose={() => {
            setDeleteOpen(false);
            setConfirmText("");
          }}
          icon="trash-2"
          iconClass="err"
          title={t(lang, "settings.deleteTitle")}
          footer={
            <>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setDeleteOpen(false);
                  setConfirmText("");
                }}
              >
                {t(lang, "settings.cancel")}
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={confirmText !== confirmWord || deleteBusy}
                onClick={() => void doDelete()}
              >
                <Icon name="trash-2" size="sm" />
                {t(lang, "settings.deleteButton")}
              </button>
            </>
          }
        >
          <p className="small">{t(lang, "settings.deleteModalBody")}</p>
          <div className="fld">
            <label className="label" htmlFor="cf">
              {t(lang, "settings.deletePlaceholder", { word: confirmWord })}
            </label>
            <input
              id="cf"
              className="field mono"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
            />
          </div>
        </Modal>
      ) : null}
    </>
  );
}
