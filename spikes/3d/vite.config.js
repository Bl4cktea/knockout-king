import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  plugins: [viteSingleFile()],
  server: { fs: { allow: ['../..'] } },
  build: { target: 'es2022', minify: true },
});
