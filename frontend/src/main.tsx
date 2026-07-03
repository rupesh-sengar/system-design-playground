import React from "react";
import ReactDOM from "react-dom/client";
import { Provider } from "react-redux";
import App from "@/App";
import { store } from "@/app/store";
import { AppAuthProvider } from "@/features/auth/app-auth";
import { initializeAnalytics } from "@/shared/analytics/analytics";
import { ToastProvider } from "@/shared/toast/toast-provider";
import "@/styles/base.css";

initializeAnalytics();

ReactDOM.createRoot(document.getElementById("app") as HTMLElement).render(
  <React.StrictMode>
    <Provider store={store}>
      <ToastProvider>
        <AppAuthProvider>
          <App />
        </AppAuthProvider>
      </ToastProvider>
    </Provider>
  </React.StrictMode>,
);
