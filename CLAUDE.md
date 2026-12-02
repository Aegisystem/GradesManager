# GradesManager

Online gradebook on Cloudflare Workers (React Router framework mode, D1 via Drizzle). Read `README.md` for commands.

## Rules

- **Public repo: never commit real student data.** No spreadsheets, MATR43 rosters, or real names, codes, emails, ID numbers or phones, in code, tests, fixtures, issues or commits. Invent data.
- **Shared Cloudflare account.** It also hosts another project. Only touch the resources declared in `wrangler.jsonc`; never use KV. Free limits are per account, so keep D1 reads and writes lean.
- Code in English; UI text in Spanish. Name things with the terms in `CONTEXT.md`.
- Run `npm run typecheck` and `npm test` before committing.
- Design every screen with the `impeccable` skill.

## Agent skills

### Issue tracker

GitHub Issues in `Aegisystem/GradesManager` (public repo: never put real student data in issues). See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
