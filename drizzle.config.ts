import { defineConfig } from 'drizzle-kit'

// `generate` is the only drizzle-kit command this repo runs. `push` would make
// a database that exists without a migration, which is the one state the
// packaged app cannot recover from (docs/architecture/data.md).
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/main/db/schema.ts',
  out: './drizzle',
})
