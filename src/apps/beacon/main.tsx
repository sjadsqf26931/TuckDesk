import React from "react";
import ReactDOM from "react-dom/client";
import "@/styles/index.css";
import { StashBeaconApp } from "./StashBeaconApp";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <StashBeaconApp />
  </React.StrictMode>,
);
