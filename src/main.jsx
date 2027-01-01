import React from "react";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import SupportPage from "./SupportPage.jsx";
import "./index.css";
import "./mobile-app.css";

if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add("capacitor-native");
  StatusBar.setStyle({ style: Style.Dark }).catch((error) => console.warn("GoMarket status bar styling unavailable:", error));
}

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(error, info) {
    console.error("GoMarket UI error boundary caught an application error.", error, info);
  }
  render() {
    if (this.state.hasError) {
      return <main role="alert" style={{minHeight:"100vh",display:"grid",placeContent:"center",padding:24,textAlign:"center",fontFamily:"Arial,sans-serif",color:"#17231f"}}>
        <h1>GoMarket is having a temporary problem</h1>
        <p>Your account data has not been deleted. Please reload the page.</p>
        <button type="button" onClick={() => window.location.reload()} style={{padding:"12px 20px",border:0,borderRadius:9,background:"#16734c",color:"#fff",fontWeight:700}}>Reload GoMarket</button>
      </main>;
    }
    return this.props.children;
  }
}

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.warn("GoMarket offline support could not be registered:", error);
    });
  });
}

const rootElement = document.getElementById("root");
if (rootElement) {
  const isPublicSupportRoute = window.location.pathname === "/support" || window.location.pathname === "/support/";
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <AppErrorBoundary>{isPublicSupportRoute ? <SupportPage /> : <App />}</AppErrorBoundary>
    </React.StrictMode>
  );
}
