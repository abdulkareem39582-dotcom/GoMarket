import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom"],
          "supabase-vendor": ["@supabase/supabase-js"],
          "capacitor-vendor": ["@capacitor/core", "@capacitor/app", "@capacitor/splash-screen"]
        }
      }
    }
  }
});
