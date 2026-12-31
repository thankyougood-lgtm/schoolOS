import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// One shared .env at the project root configures both backend and frontend.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', '');
  const port = Number(env.FRONTEND_PORT || 3001);

  return {
    plugins: [react()],
    envDir: '..',
    server: {
      port,
      strictPort: true,
    },
    preview: {
      port,
      strictPort: true,
    },
  };
});
