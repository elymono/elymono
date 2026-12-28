// config/default.ts — Default configuration for all environments
export default {
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
  database: {
    url: 'postgres://localhost:5432/myapp_dev',
    poolSize: 5,
  },
  app: {
    name: 'hello-world',
    version: '0.1.0',
  },
}
