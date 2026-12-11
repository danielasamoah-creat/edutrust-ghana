import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: [
          'assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg',
        ],
        manifest: {
          id: '/',
          name: 'EduTrust Ghana',
          short_name: 'EduTrust',
          description:
            'Your Trusted Partner in Education — Discover. Learn. Choose. Succeed. Ghanaian Institutions, BECE & WASSCE Results Access, STEM, TVET, Career Assessment & Admission Guidance.',
          theme_color: '#0B0B60',
          background_color: '#F2F2F2',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2,jpg}'],
          globIgnores: [
            '**/pwa-*.png',
            '**/EduTrust_Ghana_Education_Dashboard_*.png',
            '**/Paste_November_*',
            '**/hero_ghana_students_banner_1796767092614.jpg',
            '**/shs_guide_app_icon_1794936049204.jpg',
            '**/shs_guide_blue_icon_1795002709736.jpg',
          ],
          navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//, /^\/learning-materials\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365},
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365},
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            // Never cache private administrator, counsellor, candidate, booking, authentication, webhook, or submission endpoints
            {
              urlPattern: /\/api\/(admin|counsellor|auth|webhooks)\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\/api\/public\/(checklist|support|ad-enquiry|institution-submissions|bookings|career-assessment)/i,
              handler: 'NetworkOnly',
            },
            // Safe offline handling: cache ONLY public read-only catalog endpoints, never private candidates/bookings/auth/admin
            {
              urlPattern: /\/api\/public\/(schools|programmes|stem|tvet|careers|prospectuses|learning-resources|opportunities)/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'edutrust-public-catalog-cache',
                expiration: {maxEntries: 50, maxAgeSeconds: 60 * 60 * 24},
                cacheableResponse: {statuses: [0, 200]},
              },
            },
          ],
        },
        devOptions: {
          enabled: process.env.DISABLE_HMR !== 'true',
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        writeBundle(): void {
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          const unreferencedImages = new Set([
            'hero_ghana_students_banner_1796767092614.jpg',
            'shs_guide_app_icon_1794936049204.jpg',
            'shs_guide_blue_icon_1795002709736.jpg',
          ]);
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {
              recursive: true,
              force: true,
              filter: (sourcePath) => !unreferencedImages.has(path.basename(sourcePath)),
            });
          }
          // Prune unreferenced design mockups from dist output copied from public/assets/aistudio
          for (const deadFile of [
            'EduTrust_Ghana_Education_Dashboard_8a743225.png',
            'Paste_November_17__2026_-_5_19PM_4c7b2c21',
          ]) {
            const target = path.resolve(distDir, 'assets/aistudio', deadFile);
            if (fs.existsSync(target)) {
              fs.rmSync(target, {force: true});
            }
          }
        },
      },
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30},
              {name: 'vendor-motion', test: /node_modules[\\/](motion|framer-motion)[\\/]/, priority: 25},
              {name: 'vendor-icons', test: /node_modules[\\/]lucide-react[\\/]/, priority: 20},
              {name: 'vendor-capacitor', test: /node_modules[\\/](@capacitor|capacitor-)[\\/]/, priority: 15},
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
