import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiPatchSettings, fetchMe, type SessionUser } from "./api.ts";
import { detectLang, type Lang } from "./i18n.ts";

export type UiTheme = "light" | "dark";

function detectTheme(): UiTheme {
  if (typeof document !== "undefined" && document.documentElement.classList.contains("dark")) {
    return "dark";
  }
  try {
    const saved = localStorage.getItem("azslides:theme");
    if (saved === "dark" || saved === "light") return saved;
  } catch {
    /* ignore */
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

interface SessionCtx {
  user: SessionUser | null;
  lang: Lang;
  deckLang: Lang;
  theme: UiTheme;
  setTheme: (t: UiTheme) => void;
  toggleTheme: () => void;
  setLang: (l: Lang) => void;
  setDeckLang: (l: Lang) => void;
  refresh: () => Promise<void>;
  setUser: (u: SessionUser | null) => void;
}

const Ctx = createContext<SessionCtx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [theme, setThemeState] = useState<UiTheme>(() => detectTheme());
  const [lang, setLangState] = useState<Lang>(() => detectLang());
  const [deckLang, setDeckLangState] = useState<Lang>(() => detectLang());

  const refresh = useCallback(async () => {
    try {
      const me = await fetchMe();
      setUser(me);
      if (me) {
        setLangState(me.uiLang);
        setDeckLangState(me.deckLang);
      }
    } catch {
      // API unreachable in static deploy: treat as signed out.
      setUser(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const setLang = useCallback(
    (l: Lang) => {
      setLangState(l);
      localStorage.setItem("azslides_ui_lang", l);
      document.documentElement.lang = l;
      if (user)
        void apiPatchSettings({ uiLang: l })
          .then((r) => setUser(r.user))
          .catch(() => {});
    },
    [user],
  );

  const setDeckLang = useCallback(
    (l: Lang) => {
      setDeckLangState(l);
      localStorage.setItem("azslides_deck_lang", l);
      if (user)
        void apiPatchSettings({ deckLang: l })
          .then((r) => setUser(r.user))
          .catch(() => {});
    },
    [user],
  );

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setTheme = useCallback((next: UiTheme) => {
    setThemeState(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem("azslides:theme", next);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [setTheme, theme]);

  return (
    <Ctx.Provider
      value={{
        user,
        lang,
        deckLang,
        theme,
        setTheme,
        toggleTheme,
        setLang,
        setDeckLang,
        refresh,
        setUser,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useSession(): SessionCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useSession outside SessionProvider");
  return ctx;
}
