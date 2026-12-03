import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Served from pranavgudise.dev/golive-console/ (GitHub Pages project site).
export default defineConfig({ base: "/golive-console/", plugins: [react()] });
