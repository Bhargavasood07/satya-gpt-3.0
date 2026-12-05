import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import virusTotalHandler from './api/virustotal.js'

/**
 * Local dev plugin so /api/virustotal executes on the Node server side
 * using VT_API_KEY (never exposed in the browser bundle via VITE_*).
 */
function localVirusTotalApiPlugin(vtApiKey) {
  const attachMiddleware = (middlewares) => {
    middlewares.use('/api/virustotal', async (req, res) => {
      if (vtApiKey && !process.env.VT_API_KEY) {
        process.env.VT_API_KEY = vtApiKey;
      }
      await virusTotalHandler(req, res);
    });
  };

  return {
    name: 'local-virustotal-api',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [react(), localVirusTotalApiPlugin(env.VT_API_KEY)],
    build: {
      // Completely disable source maps so source code cannot be viewed in DevTools
      sourcemap: false,
      cssMinify: true,
      // Strip all copyright comments or code annotations from final JavaScript bundles
      legalComments: 'none',
      // Increase chunk size warning limit for library-heavy builds
      chunkSizeWarningLimit: 1200,
      rollupOptions: {
        output: {
          // Obfuscate generated asset filenames
          entryFileNames: 'assets/[hash].js',
          chunkFileNames: 'assets/[hash].js',
          assetFileNames: 'assets/[hash].[ext]',
          // Code-split heavy libraries via function-based manualChunks (Vite 8 / rolldown)
          manualChunks(id) {
            const normalizedId = id.replace(/\\/g, '/');
            if (normalizedId.includes('node_modules/react-dom') || normalizedId.includes('node_modules/react/')) {
              return 'vendor-react';
            }
            if (normalizedId.includes('node_modules/framer-motion')) {
              return 'vendor-motion';
            }
            if (normalizedId.includes('node_modules/pdfjs-dist')) {
              return 'vendor-pdf';
            }
            if (normalizedId.includes('node_modules/mammoth') || normalizedId.includes('node_modules/xlsx')) {
              return 'vendor-docs';
            }
            if (normalizedId.includes('node_modules/i18next') || normalizedId.includes('node_modules/react-i18next')) {
              return 'vendor-i18n';
            }
            if (normalizedId.includes('node_modules/html5-qrcode')) {
              return 'vendor-qr';
            }
            if (normalizedId.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
          },
        },
      },
    },
  };
})
