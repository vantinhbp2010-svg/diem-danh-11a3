import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "icon-192.png", "icon-512.png"],
      manifest: {
        name: "Điểm danh 11A3",
        short_name: "11A3",
        description: "Hệ thống điểm danh lớp 11A3 THPT Bình Long",
        theme_color: "#2563eb",
        background_color: "#ffffff",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,jpg,jpeg,webp,woff2}"],
        globIgnores: [
          "**/assets/News-*.js",
          "**/assets/Tab*-*.js",
          "**/assets/QuanLyLop-*.js",
          "**/assets/QuanLyThongBao-*.js",
          "**/assets/vendor-face-*.js",
        ],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.origin === self.location.origin && url.pathname.includes("/firebase"),
            handler: "NetworkFirst",
            options: {
              cacheName: "firebase-cache",
            },
          },
          {
            urlPattern: ({ url }) =>
              url.origin === self.location.origin &&
              /\/assets\/(?:News|Tab[^/]*|QuanLyLop|QuanLyThongBao|vendor-face)-[^/]+\.js$/.test(
                url.pathname
              ),
            handler: "CacheFirst",
            options: {
              cacheName: "lazy-tab-chunks",
            },
          },
        ],
      },
    }),
  ],
  build: {
    target: "es2020",
    cssCodeSplit: true,
    minify: "esbuild",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          "vendor-react": ["react", "react-dom", "react-router-dom"],
          "vendor-firebase": [
            "firebase/app",
            "firebase/auth",
            "firebase/firestore",
            "firebase/storage",
          ],
          "vendor-chart": ["chart.js", "react-chartjs-2"],
          "vendor-motion": ["framer-motion"],
          "vendor-face": ["face-api.js"],
          "vendor-xlsx": ["xlsx"],
        },
      },
    },
    chunkSizeWarningLimit: 1000,
  },
  server: {
    host: true,
    watch: {
      ignored: [
        "**/service-account*.json",
        "**/*-service-account*.json",
        "**/*firebase-adminsdk*.json",
      ],
    },
  },
});