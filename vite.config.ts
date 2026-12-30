import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  build: { rollupOptions: { input: ['index.html', 'chiavi.html'] } },
  plugins: [
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false,
      injectManifest: { globPatterns: ['**/*.{html,js,css,png,svg,webmanifest}'], globIgnores: ['**/worker.min-*.js', '**/tesseract-core-*.js'] },
      manifest: {
        name: 'Armadietto',
        short_name: 'Armadietto',
        description: 'Terapie e medicinali di casa',
        lang: 'it',
        id: '/',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#fff6e9',
        theme_color: '#fff6e9',
        icons: [
          { src: '/icona-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icona-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
});
