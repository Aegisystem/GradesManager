# GradesManager

An online gradebook. Teachers grade and publish; students sign in with Google and check their own grades. Live at <https://grades.aegisystem.xyz>.

- Domain glossary: [CONTEXT.md](CONTEXT.md)
- Decisions: [docs/adr](docs/adr/)
- Plan and slices: [docs/implementation-plan.md](docs/implementation-plan.md) and the GitHub issues

Stack: React Router (framework mode) on Cloudflare Workers, D1 through Drizzle, Vitest. Code in English, UI in Spanish.

## Run locally

Requires Node 22.

```bash
npm install
npm run db:migrate:local
npm run dev
```

## Check

```bash
npm run typecheck
npm test
```

## Database changes

1. Edit `app/db/schema.ts`.
2. `npm run db:generate` writes a SQL migration to `drizzle/migrations/`. For data changes, use `npx drizzle-kit generate --custom --name <name>` and write the SQL by hand.
3. `npm run db:migrate:local` applies it locally. Production gets it on deploy.

## Secrets

Set with `npx wrangler secret put <NAME>` (production) and in `.dev.vars` (local, never committed):

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: the Google OAuth client.
- `BETTER_AUTH_SECRET`: signs session cookies. Any long random string.
- `ADMIN_EMAILS`: admin emails separated by commas or spaces (not semicolons). Admins must have a Google-verified email.

Locally, `.dev.vars` also sets `BETTER_AUTH_URL=http://localhost:5173`.

## Deploy

Every push to `main` runs typecheck and tests, applies D1 migrations and deploys, using the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets.

To deploy by hand from a machine where `wrangler login` was done:

```bash
npm run db:migrate:remote
npm run deploy
```

## Rules

- The repo is public. Never commit real student data: no spreadsheets, rosters or real names, codes or emails, not even in tests.
- The Cloudflare account is shared with another project, and free limits are per account. Only touch the resources declared in `wrangler.jsonc`.
