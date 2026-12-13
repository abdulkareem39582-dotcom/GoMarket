import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: ["gomarket-homepage-redesign-7004576caf9db4ac.v0.build"]
  }
});
