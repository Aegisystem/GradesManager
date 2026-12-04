# Handoff: where the work stands

Written on 2026-12-03 and updated on 2026-12-04 for the next agent. Read `CLAUDE.md`, `CONTEXT.md` and `docs/adr/` first. Then read this note, and update it whenever the state below changes.

## What is in production

`main` holds tickets #1–#6, #8 and #10–#12. Every merge to `main` deploys to grades.aegisystem.xyz and applies the D1 migrations.

## Open pull requests

The stack below is waiting for the owner. **Never merge unless the owner says so in their own words.**

The PRs are stacked: each one's base is the branch of the PR before it. Merge them in this order, pointing each one at `main` first, with merge commits rather than squash.

| PR | Issue | Base | Reviewed? |
|---|---|---|---|
| [#30](https://github.com/Aegisystem/GradesManager/pull/30) | #13 Amendments, plan changes, History | `main` | Code review done; its fixes are in |
| [#31](https://github.com/Aegisystem/GradesManager/pull/31) | #7 Re-upload a roster (diff, withdrawn) | #30 | Tests and a browser check only |
| [#32](https://github.com/Aegisystem/GradesManager/pull/32) | #9 Duplicate a section | #31 | Tests and a browser check only |
| [#33](https://github.com/Aegisystem/GradesManager/pull/33) | #19 Close and reopen a section | #32 | Tests and a browser check only |
| [#34](https://github.com/Aegisystem/GradesManager/pull/34) | #18 Bonus points | #33 | Tests and a browser check only |
| [#35](https://github.com/Aegisystem/GradesManager/pull/35) | #15 Teaching assistants | #34 | Tests and a browser check only |
| [#36](https://github.com/Aegisystem/GradesManager/pull/36) | #16 Schedule and sessions | #35 | Tests and a browser check only |
| [#37](https://github.com/Aegisystem/GradesManager/pull/37) | #17 Take attendance, attendance failure | #36 | Tests and a browser check only |
| [#38](https://github.com/Aegisystem/GradesManager/pull/38) | #14 Teams and overrides | #37 | Tests and a browser check only |

| [#40](https://github.com/Aegisystem/GradesManager/pull/40) | #20 Exports | #38 | Reviewed in #41 |
| [#41](https://github.com/Aegisystem/GradesManager/pull/41) | Fixes from the review of #31–#40, plus guarding concurrent plan changes | #40 | — |

The review of #31–#40 was done on 2026-12-04, and its fixes are all in #41. Merge #41 together with the rest of the stack, never on its own before them.

## What is left

1. **Impeccable finish review** of the new screens (`grupos.lista`, `.puntos`, `.monitores`, `.equipos`, `.asistencia`, `.asistencia.sesion`, `.exportar`), in light and dark. CLAUDE.md asks for it.
2. **#12** stays open for one item: the local-only comparison against the owner's 2026B grade spreadsheet. Ask the owner where the file is; it was never found. Never commit the file or the results.
3. **#4** closes when the owner confirms Google sign-in works in production. **#22** waits for the owner to enter the Branding URLs in Google Cloud.
4. **Confirm the July 9 holiday** (Virgen de Chiquinquirá, Ley 2578 of 2026) against the official calendar. It was added from press sources.
5. **Workers CPU:** the Sábana (`getGradebook`) is near the Workers Free limit of 10 ms CPU per request for large sections. Watch it in production. If it goes over, build the grid in the browser.
6. **Minor items:**
   - Duplicating a section keeps `byTeam` on activities that have no teams yet.
   - `sectionRoleOf` makes up to 3 reads one after another; one query would do.
   - Some writes still check whether the section is closed before the batch, not inside it: plan edits, bonus, attendance, teams and the roster.

## Decisions made along the way

Each of these is recorded where it lives.

- **ADR 0004:** the Current Grade is the points accumulated so far. Each activity carries an equal share of its category's weight. "Needed to pass" targets 2.995, is rounded up, and leaves bonus points out.
- **After publishing:**
  - Changing a graded row is an Amendment: it needs a reason and a History entry. This includes a change to the feedback alone or to the late / not-submitted marks.
  - A student who is still Pending can get a first grade with no reason, which is still recorded (ADR 0003).
  - A published grade never goes back to Pending.
  - Weights change only through «Cambiar pesos …», all at once, adding up to 100 % and with a reason. New categories start at 0 %.
- **Saves are guarded inside their D1 batch.** The guard condition sits in the SQL, and a random `activity_mark.revision` claims the row. Amendments only apply if the row is unchanged since it was read.
- **History is append-only:** triggers in migration 0009 refuse UPDATE and DELETE, and a test checks they exist. Students see entries about their own grades, plan changes, closing and reopening. They never see publications, another student's entries, or an email address.
- **Withdrawn students** keep read-only access to their grades.
- **Teaching assistants:** the role is per section. They grade only activities assigned to them, and only before those are published.

## How to work here

- **Use Node 22:** `export PATH=/Users/aegisystem/.nvm/versions/node/v22.17.1/bin:$PATH`. The shell may default to Node 20, which breaks Vitest.
- **Checks:** `npm run typecheck` and `npx vitest run`. Server tests run on in-memory SQLite (`app/test/db.ts`).
- **Database changes:** edit `app/db/schema.ts`, then run `npx drizzle-kit generate --name <name>`. Apply locally with `npm run db:migrate:local`.
- **Local manual testing:** use the dev server (`.claude/launch.json`, name `dev`) with invented users only.
  - Insert a `user` and a `session` row in the local D1.
  - Sign the token with the local `BETTER_AUTH_SECRET` from `.dev.vars`. Read that value only inside a script and never print it.
  - Set the cookie as `better-auth.session_token=<token>.<base64 HMAC-SHA256>`, URL-encoded.
- **Process:**
  - Write tests first.
  - Review each branch yourself and fix what you find. The owner asked not to use many subagents, because they use up their quota.
  - Open stacked PRs.
  - Name things with the terms in `CONTEXT.md`. Code is in English; UI copy is in Spanish.
- **Never** commit real student data, touch the other project's Cloudflare resources, use KV, or read secret values.
