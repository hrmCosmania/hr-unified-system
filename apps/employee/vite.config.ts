import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // แอพพนักงานของระบบ HR รวมศูนย์: เสิร์ฟที่ /me/ และ build ลงโฟลเดอร์ me/ ที่รากของ repo
  base: "/me/",
  build: { outDir: "../../me", emptyOutDir: true },
  server: { port: 5175 },
});
