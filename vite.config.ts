import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  build: {
    chunkSizeWarningLimit: 700,
    modulePreload: {
      resolveDependencies(_filename, deps) {
        return deps.filter((dep) => !dep.includes('workbench-deep'));
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          const n = id.split('\\').join('/');
          if (
            n.includes('/node_modules/react/') ||
            n.includes('/node_modules/react-dom/') ||
            n.includes('/node_modules/scheduler/')
          ) {
            return 'react';
          }
          if (n.includes('/node_modules/three/')) {
            return 'three';
          }
          if (
            n.includes('/src/graphics/') ||
            n.includes('/src/engines/systemTopology3dEngine') ||
            n.includes('/src/engines/astPolicyEngine') ||
            n.includes('/src/engines/progression') ||
            n.includes('/src/engines/sm2') ||
            n.includes('/src/components/SystemTopology3DStage')
          ) {
            return 'graphics-aaa';
          }
          if (
            n.includes('/node_modules/qrcode/') ||
            n.includes('/src/components/WorkbenchDeep') ||
            n.includes('/src/components/CatalogSection') ||
            n.includes('/src/components/AlgorithmVisualizerLab') ||
            n.includes('/src/components/SystemDesignCapacityLab') ||
            n.includes('/src/components/CodeSandboxLab') ||
            n.includes('/src/components/FlashcardTrainer') ||
            n.includes('/src/components/CertificateModal') ||
            n.includes('/src/components/CheckoutModal') ||
            n.includes('/src/data/') ||
            n.includes('/src/engines/algoVisualizerEngine') ||
            n.includes('/src/engines/systemDesignEngine') ||
            n.includes('/src/engines/grader') ||
            n.includes('/src/engines/jsInterpreter') ||
            n.includes('/src/engines/certificate') ||
            n.includes('/src/engines/pricing') ||
            n.includes('/src/engines/vietqr')
          ) {
            return 'workbench-deep';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
