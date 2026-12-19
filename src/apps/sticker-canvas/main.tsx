import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/index.css";
import { StickerCanvasApp } from "./StickerCanvasApp";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <StickerCanvasApp />
  </StrictMode>,
);
