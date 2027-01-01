import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/schema/schema-pg.ts',
  out: './drizzle/pg',
  dialect: 'postgresql',
});
