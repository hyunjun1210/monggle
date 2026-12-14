import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

// base: './' 로 두면 웹(하위 경로 호스팅), Tauri, Capacitor 모두 같은 빌드를 씁니다.
export default defineConfig({
  base: './',
  clearScreen: false,
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: { port: 5173, strictPort: true },
  build: {
    target: 'es2020',
    outDir: 'dist',
    chunkSizeWarningLimit: 1500,
  },
});
