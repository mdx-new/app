/**
 * Builds the dashboard into plain files that the server hands out under /_studio/.
 *
 * `pnpm --filter @mdxnew/studio dev` runs it with live reload against a running server
 * (set DOCS_ADMIN_URL if that server is not on http://admin.localhost:3000).
 */
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** The design tokens point at "../fonts/"; inside the theme package the fonts sit beside them. */
const themeFonts = (): Plugin => ({
  name: 'theme-fonts',
  enforce: 'pre',
  transform(code, id) {
    if (id.endsWith('/theme/assets/tokens.css')) return code.replaceAll('url("../fonts/', 'url("./fonts/');
  },
});

const server = process.env.DOCS_ADMIN_URL ?? 'http://admin.localhost:3000';
// The server only accepts changes that come from its own address.
const proxy = { target: server, changeOrigin: true, headers: { origin: server } };

export default defineConfig({
  base: '/_studio/',
  plugins: [themeFonts(), react()],
  // Nothing is inlined as a data: URL, so the strict content security policy holds.
  build: { assetsInlineLimit: 0 },
  server: { proxy: { '/api': proxy, '/_auth': proxy } },
});
