import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    // In the factory, browsers in E2B sandboxes open the app through the workspace sandbox's public URL.
    allowedHosts: ['.e2b.app', '.e2b.dev'],
  },
});
