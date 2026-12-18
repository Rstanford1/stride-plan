import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AppProvider } from "./data/app-context";
import { PortableStartup } from "./components/PortableStartup";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PortableStartup>
      <AppProvider>
        <App />
      </AppProvider>
    </PortableStartup>
  </StrictMode>,
);
