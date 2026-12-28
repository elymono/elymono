// config/development.ts — Development environment overrides
export default {
  database: {
    url: 'postgres://localhost:5432/myapp_dev',
    poolSize: 2,
  },
  debug: true,
}
