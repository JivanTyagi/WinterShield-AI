import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Prepare lazy dashboard dependencies before the first analysis in development.
  optimizeDeps: { include: ["leaflet", "react-leaflet", "recharts", "lucide-react"] },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:5000",
    },
  },
});
