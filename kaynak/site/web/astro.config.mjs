import { defineConfig } from 'astro/config';

// TABAN: yayin alt yolu. Ornek: github.io/anahtarlik/yeni/ icin TABAN=/anahtarlik/yeni/ npm run build
// SITE: tam adres (kanonik/og icin). Ozel alan adina gecince ikisi de '/' ve alan adi olur.
export default defineConfig({
  site: process.env.SITE || 'https://silllicon4664.github.io',
  base: process.env.TABAN || '/',
  trailingSlash: 'always',
  build: { format: 'directory', assets: 'v' },
  devToolbar: { enabled: false },
  vite: { build: { chunkSizeWarningLimit: 700 } },
});
