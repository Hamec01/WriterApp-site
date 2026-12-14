import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

// ============================================================
// ⚙️ Конфигурация Vite для WriterApp
// ============================================================
//
// Работает в связке с Electron (main.js).
// Сервер обслуживает index.html из src/renderer.
// Папка сборки — dist/renderer.
//
// ============================================================

export default defineConfig({
  root: resolve(__dirname, "src/renderer"), // точка входа React-приложения
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "src/renderer"), // короткий импорт "@/components/..."
    },
  },
  server: {
    port: 3000,
    strictPort: true,
    open: false,
    cors: true,
  },
  build: {
    outDir: resolve(__dirname, "dist/renderer"),
    emptyOutDir: true,
    // Упрощаем конфигурацию для избежания ошибок с порядком загрузки
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom'],
          editor: ['@tiptap/core', '@tiptap/react', '@tiptap/starter-kit'],
        },
      },
    },
    chunkSizeWarningLimit: 1000,
  },
  // Для Electron важно, чтобы пути были относительными
  base: "./",
});
