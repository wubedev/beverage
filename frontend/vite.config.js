import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('d3-') || id.includes('victory-vendor')) {
            return 'd3-vendor';
          }
          if (id.includes('recharts')) {
            return 'charts';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://localhost:5670',
        changeOrigin: true,
      },
    },
  },
});
