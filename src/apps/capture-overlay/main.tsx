import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/index.css";
import { CaptureOverlayApp } from "./CaptureOverlayApp";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CaptureOverlayApp />
  </StrictMode>,
);
