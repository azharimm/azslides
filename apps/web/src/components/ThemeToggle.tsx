import { type StringKey, t } from "../i18n.ts";
import { useSession } from "../session.tsx";
import { Icon } from "./Icon.tsx";

const LABEL_KEYS: Record<string, StringKey> = {
  light: "nav.themeLight",
  dark: "nav.themeDark",
  system: "nav.themeSystem",
};

/** 3-state theme button (design core.js): Light -> Dark -> System, icons rotate. */
export function ThemeToggle({ showLabel = true }: { showLabel?: boolean }) {
  const { lang, theme, toggleTheme } = useSession();
  const label = t(lang, LABEL_KEYS[theme] ?? "nav.themeSystem");
  return (
    <button
      type="button"
      className="tgl"
      data-mode={theme}
      onClick={toggleTheme}
      aria-label={`${t(lang, "nav.themeSystem")}: ${label}`}
      title={label}
    >
      <span className="tico" aria-hidden="true">
        <Icon name="sun" size="sm" className="s" />
        <Icon name="moon" size="sm" className="m" />
        <Icon name="sun-moon" size="sm" className="s2" />
      </span>
      {showLabel ? <span className="tl hide-sm">{label}</span> : null}
    </button>
  );
}

export function LangSwitch() {
  const { lang, setLang } = useSession();
  return (
    // biome-ignore lint/a11y/useSemanticElements: design markup uses role=group for the EN/ID pill pair
    <span className="langsw" role="group" aria-label="Interface language / Bahasa antarmuka">
      {(["en", "id"] as const).map((l) => (
        <button
          key={l}
          type="button"
          data-l={l}
          title={l === "en" ? "English interface" : "Antarmuka Bahasa Indonesia"}
          aria-pressed={lang === l}
          onClick={() => setLang(l)}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </span>
  );
}
