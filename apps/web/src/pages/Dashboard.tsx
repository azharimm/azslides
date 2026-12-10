import { Link } from "@tanstack/react-router";
import { t } from "../i18n.ts";
import { useSession } from "../session.tsx";

export function DashboardPage() {
  const { lang, user } = useSession();
  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="text-3xl font-extrabold">{t(lang, "dashboard.title")}</h1>
      {user ? (
        <>
          <p className="mt-2" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "dashboard.signedAs", { email: user.email })}
          </p>
          <p className="card mt-6 max-w-xl p-5">{t(lang, "dashboard.phaseNote")}</p>
        </>
      ) : (
        <p className="card mt-6 max-w-xl p-5">
          {t(lang, "settings.signInPrompt")}{" "}
          <Link to="/auth" className="font-bold" style={{ color: "var(--accent-ink)" }}>
            {t(lang, "nav.signIn")} →
          </Link>
        </p>
      )}
    </div>
  );
}
