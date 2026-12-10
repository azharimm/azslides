import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Chrome } from "./components/Chrome.tsx";
import { AuthPage } from "./pages/Auth.tsx";
import { LandingPage } from "./pages/Landing.tsx";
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

const rootRoute = createRootRoute({
  component: () => (
    <SessionProvider>
      <Chrome>
        <Outlet />
      </Chrome>
    </SessionProvider>
  ),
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
  settingsRoute,
  previewRoute,
]);

const router = createRouter({ routeTree });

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
