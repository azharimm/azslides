import { Link } from "@tanstack/react-router";
import { type StringKey, t } from "../i18n.ts";
import { useSession } from "../session.tsx";
import { LogoMark } from "./Logo.tsx";
import { LangSwitch } from "./ThemeToggle.tsx";

/** Page-owned topbar (design dashboard/settings shell): mobile brand, page
 * title, and a right slot. AppShell skips its own mobile bar on these pages. */
export function AppTopbar({
  titleKey,
  children,
}: {
  titleKey: StringKey;
  children?: React.ReactNode;
}) {
  const { lang } = useSession();
  return (
    <header className="topbar">
      <Link className="brand mbar" to="/" aria-label="AzSlides">
        <LogoMark />
      </Link>
      <h1>{t(lang, titleKey)}</h1>
      <div className="tb-r">
        <span className="mbar" style={{ gap: 6 }}>
          <LangSwitch />
        </span>
        {children}
      </div>
    </header>
  );
}
