import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Chrome } from "./components/Chrome.tsx";
import { AuthPage } from "./pages/Auth.tsx";
import { DashboardPage } from "./pages/Dashboard.tsx";
import { LandingPage } from "./pages/Landing.tsx";
import { OnboardingPage } from "./pages/Onboarding.tsx";
import { PreviewPage } from "./pages/Preview.tsx";
import { SettingsPage } from "./pages/Settings.tsx";
import { TemplatesPage } from "./pages/Templates.tsx";
import { SessionProvider } from "./session.tsx";
import "./styles.css";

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
