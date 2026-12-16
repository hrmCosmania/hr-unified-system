import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ("serviceWorker" in navigator && !/[?&]demo=1\b/.test(location.search) && location.protocol === "https:") {
  addEventListener("load", () => navigator.serviceWorker.register("/me/sw.js", { scope: "/me/" }).catch(() => {}));
}
