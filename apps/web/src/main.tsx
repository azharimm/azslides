import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  lazyRouteComponent,
  Outlet,
  RouterProvider,
  useLocation,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AppShell } from "./components/AppShell.tsx";
import { MarketingChrome } from "./components/Chrome.tsx";
import { Wordmark } from "./components/Logo.tsx";
import { LangSwitch, ThemeToggle } from "./components/ThemeToggle.tsx";
import { AuthPage } from "./pages/Auth.tsx";
import { LandingPage } from "./pages/Landing.tsx";
import { NotFoundPage } from "./pages/NotFound.tsx";
import { OnboardingPage } from "./pages/Onboarding.tsx";
import { SettingsPage } from "./pages/Settings.tsx";
import { TemplatesPage } from "./pages/Templates.tsx";
import { SessionProvider } from "./session.tsx";
import "./styles.css";

// Heavier authenticated pages load on demand, keeping the landing bundle lean.
const DashboardPage = lazyRouteComponent(() => import("./pages/Dashboard.tsx"), "DashboardPage");
const DeckViewPage = lazyRouteComponent(() => import("./pages/DeckView.tsx"), "DeckViewPage");
const NewDeckPage = lazyRouteComponent(() => import("./pages/NewDeck.tsx"), "NewDeckPage");
const PreviewPage = lazyRouteComponent(() => import("./pages/Preview.tsx"), "PreviewPage");
const PresenterPage = lazyRouteComponent(() => import("./pages/Presenter.tsx"), "PresenterPage");

function MiniChrome({ langSwitch = false }: { langSwitch?: boolean }) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="nav solid">
        <div className="nav-in">
          <Link className="brand" to="/" aria-label="AzSlides">
            <Wordmark />
          </Link>
          <nav className="nav-links">
            {langSwitch ? <LangSwitch /> : null}
            <ThemeToggle />
          </nav>
        </div>
      </header>
      <Outlet />
    </div>
  );
}

function ShellSwitch() {
  const pathname = useLocation({ select: (l) => l.pathname });
  const clean = pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  // Editor and presenter are chromeless stages (design): no nav, no footer.
  if (/^\/deck\/[^/]+$/.test(clean) || clean === "/present" || /^\/present\/[^/]+$/.test(clean)) {
    return <Outlet />;
  }
  // Templates is a standalone showcase with its own brand header (design templates.html).
  if (clean === "/templates") return <Outlet />;
  // Auth and onboarding use the design mini header (brand + lang switch + theme only).
  if (clean === "/auth") return <MiniChrome langSwitch />;
  if (clean === "/onboarding") return <MiniChrome />;
  // Signed-in app pages live in the sidebar shell (design shell.js).
  if (clean === "/dashboard" || clean === "/new" || clean === "/settings") {
    return (
      <AppShell>
        <Outlet />
      </AppShell>
    );
  }
  return (
    <MarketingChrome>
      <Outlet />
    </MarketingChrome>
  );
}

const rootRoute = createRootRoute({
  component: () => (
    <SessionProvider>
      <ShellSwitch />
    </SessionProvider>
  ),
  notFoundComponent: NotFoundPage,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: LandingPage,
});
const templatesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/templates",
  component: TemplatesPage,
});
const authRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/auth",
  component: AuthPage,
});
const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/onboarding",
  component: OnboardingPage,
});
const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard",
  component: DashboardPage,
});
const newDeckRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/new",
  component: NewDeckPage,
});
const deckRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/deck/$id",
  component: DeckViewPage,
});
const presentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/present/$id",
  component: PresenterPage,
});
const presentExampleRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/present",
  component: PresenterPage,
});
const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsPage,
});
const previewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/preview",
  component: PreviewPage,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  templatesRoute,
  authRoute,
  onboardingRoute,
  dashboardRoute,
  newDeckRoute,
  deckRoute,
  presentRoute,
  presentExampleRoute,
  settingsRoute,
  previewRoute,
]);

const router = createRouter({
  routeTree,
  defaultNotFoundComponent: NotFoundPage,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const el = document.getElementById("root");
if (!el) throw new Error("missing #root");
createRoot(el).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
