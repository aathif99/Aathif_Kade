import { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import "./fonts.css";
import "./styles.css";
import "./portal.css";
import { api, type PublicData } from "./api";
import { Public } from "./public";
import { Button, errorText } from "./ui";
const Owner = lazy(() => import("./owner"));
const AuthPage = lazy(() => import("./auth-pages"));
const Customer = lazy(() => import("./customer"));
function App() {
  const [data, set] = useState<PublicData>(),
    [error, fail] = useState(""),
    location = useLocation();
  const refresh = async () => {
    const next = await api<PublicData>("/public");
    set(next);
    fail("");
  };
  useEffect(() => {
    refresh().catch((e) => fail(errorText(e)));
  }, []);
  useEffect(() => {
    if (!data) return;
    const page = location.pathname.split("/").filter(Boolean).pop() || "home";
    let robots = document.querySelector<HTMLMetaElement>("meta[name=robots]");
    if (!robots) {
      robots = document.createElement("meta");
      robots.name = "robots";
      document.head.appendChild(robots);
    }
    robots.content =
      /^\/(account|owner|admin|login|register|reset-password|forgot-password)(\/|$)/.test(
        location.pathname,
      )
        ? "noindex,nofollow"
        : "index,follow";
    document.title =
      (page === "prices"
        ? "Today’s Prices"
        : page.charAt(0).toUpperCase() + page.slice(1)) +
      " | " +
      data.brand.name;
    document.querySelector<HTMLLinkElement>("link[rel=icon]")!.href =
      data.brand.logo || "/brand/spice-wreath-icon.png";
    document
      .querySelector("meta[name=description]")!
      .setAttribute(
        "content",
        data.brand.name + " — " + data.brand.description,
      );
    window.scrollTo(0, 0);
  }, [location.pathname, data]);
  if (!data)
    return (
      <main className="loading" aria-live="polite">
        {error ? (
          <>
            <h1>Unable to load the trading centre</h1>
            <p>{error}</p>
            <Button onClick={() => refresh().catch((e) => fail(errorText(e)))}>
              Try again
            </Button>
          </>
        ) : (
          <div className="skeleton">Loading trading centre…</div>
        )}
      </main>
    );
  return (
    <Suspense fallback={<main className="loading">Loading workspace…</main>}>
      <Routes>
        <Route
          path="/owner/*"
          element={<Owner data={data} refreshPublic={refresh} />}
        />
        <Route
          path="/admin/login"
          element={<AuthPage key="private-login" data={data} />}
        />
        <Route
          path="/admin/*"
          element={<Owner data={data} refreshPublic={refresh} />}
        />
        <Route path="/account/*" element={<Customer data={data} />} />
        {[
          "/login",
          "/register",
          "/forgot-password",
          "/reset-password",
          "/privacy-policy",
        ].map((path) => (
          <Route
            key={path}
            path={path}
            element={<AuthPage key={path} data={data} />}
          />
        ))}
        <Route path="*" element={<Public data={data} />} />
      </Routes>
    </Suspense>
  );
}
createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
