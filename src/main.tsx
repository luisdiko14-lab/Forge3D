import React from "react";
import ReactDOM from "react-dom/client";
import "@/monacoSetup";
import App from "@/App";
import "@/styles/globals.css";
import "@/styles/marketplace.css";
import "@/styles/marketplace-pro.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
