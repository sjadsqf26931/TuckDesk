import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/styles/index.css";
import { DrawerApp } from "@/apps/drawer/DrawerApp";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DrawerApp />
  </StrictMode>,
);
