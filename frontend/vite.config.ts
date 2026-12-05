/// <reference types="vitest/config" />
// Vite configuration: controls how the React site is built and served in development.
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  // Plugins: React support (JSX, fast refresh) and Tailwind CSS styling.
  plugins: [react(), tailwindcss()],

  // Dev server (and `npm run preview` / `npm run share`, which reuse these settings):
  // requests starting with /api (the backend's data) or /media (uploaded
  // product photos) are forwarded to the Django backend on port 8000, so the frontend
  // can use them as if they were on the same site (which also lets login cookies work).
  server: {
    // Public share links allowed to reach the server (Vite refuses other addresses,
    // for safety): the ngrok URL, and any VS Code port-forwarding link
    // (*.devtunnels.ms; the leading dot allows every link on that site).
    allowedHosts: ["antler-plausible-resume.ngrok-free.dev", ".devtunnels.ms"],
    proxy: {
      "/api": "http://localhost:8000",
      "/media": "http://localhost:8000",
    },
  },

  // `npm run share`: builds the site the way it will be served live (a few small,
  // compressed files instead of hundreds of separate ones) and serves it on port 5174,
  // so a tunnel link (e.g. VS Code port forwarding) loads quickly for someone else.
  // The development server is too slow through a tunnel.

  // Tests (Vitest): run in a simulated browser (jsdom) and load our
  // shared setup file before each test file.
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
  },
});
