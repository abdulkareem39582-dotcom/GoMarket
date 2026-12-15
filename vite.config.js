import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "react-vendor", test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: "supabase-vendor", test: /node_modules[\\/]@supabase[\\/]/ },
            { name: "capacitor-core", test: /node_modules[\\/]@capacitor[\\/]core[\\/]/ },
            { name: "capacitor-native", test: /node_modules[\\/]@capacitor[\\/](app|splash-screen)[\\/]/ }
          ]
        }
      }
    }
  }
});
