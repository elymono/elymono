// config/production.ts — Production environment overrides
export default {
  server: {
    host: '0.0.0.0',
  },
  database: {
    poolSize: 20,
  },
  debug: false,
}
