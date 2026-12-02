# Implementation plan

Version 1 covers everything in [CONTEXT.md](../CONTEXT.md) except importing results from Nous and email notifications. The goal is to use it from the first week of term 2027A. Decisions with lasting impact are in [docs/adr](adr/).

## Architecture

- **One app**: React Router (framework mode; v8 at setup) on Cloudflare Workers, D1 through Drizzle, TypeScript everywhere. Code in English, UI in Spanish.
- **Sign-in**: Better Auth with Google. Any Google account can sign in. What a person sees comes only from their roles. Admins are bootstrapped from an `ADMIN_EMAILS` secret.
- **Grade engine**: one pure module (no I/O, no framework) that owns all grade math: activity, category, grading period, final and current grades, bonus cap, rounding and "needed to pass". It uses exact decimal arithmetic ([ADR 0001](adr/0001-round-only-at-the-end.md)). Screens and exports only call it. This is the module most worth testing.
- **History**: an append-only table. Every amendment, plan change, publication and reopening goes through one function that writes the change and its History entry in the same D1 batch, recording the actor (including admins).
- **Permissions**: one function, `can(actor, action, section)`, implementing the table below. Every loader and action calls it.
- **MATR43 parsing runs in the browser.** Only code, name and email reach the server, so ID numbers and phone numbers never leave the teacher's computer.
- **Excel export is generated in the browser** as well, to stay within the Workers CPU limits.

## Permissions

| Action | Admin | Teacher (own section) | Teaching Assistant | Student |
|---|---|---|---|---|
| Invite or deactivate teachers, set term dates | ✓ | | | |
| Create, duplicate, close, reopen a section | ✓ | ✓ | | |
| Load the roster, build teams | ✓ | ✓ | | |
| Edit the evaluation plan and rubrics | ✓ | ✓ | | |
| Grade an activity before it is published | ✓ | ✓ | Assigned activities only | |
| Publish, amend, add bonus points | ✓ | ✓ | | |
| Take attendance | ✓ | ✓ | ✓ | |
| Accept an excused absence | ✓ | ✓ | | |
| See current and final grades | ✓ | ✓ | | Own only |
| See History | ✓ | ✓ | | Entries about their own grades, plus plan changes |

## Slices

The work is tracked as GitHub issues #1–#20 in `Aegisystem/GradesManager`, with native blocking links. The issues are the source of truth; this list is the original outline.

Each slice ends deployed and demoable. Use the `impeccable` skill for every screen.

1. **Skeleton and deploy.** React Router on Workers template, D1 and Drizzle migrations, Vitest, GitHub Actions (typecheck and tests, then deploy `main` with a Cloudflare API token), served on `grades.aegisystem.xyz`. Add a `.gitignore` that blocks `*.xlsx` and `*.csv`. Check how much CPU time a server-rendered page uses against the Workers Free limit.
2. **Sign-in and admin.** Google sign-in, admin invites and deactivates teachers, terms with start and end dates, and the "No estás inscrito en ningún grupo" page.
3. **Sections and rosters.** Read MATR43 files with several sections in the browser, pick blocks, match them to existing sections by subject, section number and term or create new ones, show a diff on re-upload, and mark students as Withdrawn. Tests use an invented MATR43 file that has the real layout.
4. **Grade engine (test-first).** Criterion grades (0–5, or points out of a total), Late Submission, Pending vs. zero ([ADR 0003](adr/0003-pending-versus-zero.md)), Not Submitted, team grades with Override, category averages, grading periods, bonus cap at 5.0, half-up rounding to 2 decimals only at the end, current grade and "needed to pass".
5. **Evaluation plan.** Grading periods (3 by default), categories with weights that add up to 100%, activities with a brief link, rubrics, on-time delivery required by default, and duplicating a section ([ADR 0002](adr/0002-evaluation-plan-per-section.md)).
6. **Grading screen.** One screen per activity: students in rows, criteria in columns, then Late Submission, Not Submitted and Feedback. Tab and Enter move between cells as in Excel. Team rows have per-member Override. Plus a read-only Gradebook of the whole section.
7. **Publish and History.** Publishing warns how many grades are still Pending. Amendments and plan changes require a reason. Closing and reopening a section (reopening requires a reason).
8. **Student view (mobile-first).** Grade per activity, criterion breakdown, feedback, brief link, current grade, needed to pass, bonus points with their reasons, absences ("X de Y"), and History entries.
9. **Teaching assistants.** Invite them to a section, assign activities, and enforce their permissions.
10. **Attendance.** Schedule (1 to 3 weekdays), sessions generated within the term minus Colombian holidays (Easter-based dates and Ley Emiliani moves, computed and tested), cancel or add a session, take attendance, excused absences, attendance failure above 20%, and an alert at 15%.
11. **Bonus points.** Amount and reason, capped through the engine.
12. **Exports.** Grading-period and final grades (code and grade with 2 decimals, in MATR43 order), with a warning while any grade is Pending. Full gradebook to Excel.

## Validating the engine against 2026B

After slice 4, run the engine locally against the 2026B grade Excel and compare its final grades with column L of the "Notas" sheet. Never commit that file or the results. Small differences are expected where the Excel rounded an exam to 2 decimals.

## Defaults not discussed yet (change them if they are wrong)

- A teaching assistant cannot amend a published grade. Only the teacher or an admin can.
- A Withdrawn student can still sign in and see their grades, read-only.
- "Needed to pass" assumes the remaining weight is still open. If it needs more than 5.0, the student sees that 3.00 is no longer reachable.
- Re-uploading a MATR43 never changes a name or email silently: the change shows up in the diff.

## Risks to check early

- **The repo uses SHA-256 object format** (slice 1). This was kept on purpose. `actions/checkout` v3 and v4 fail on SHA-256 repos ([actions/checkout#1843](https://github.com/actions/checkout/issues/1843)), so pin a version that supports it and prove it with the first CI run. If Cloudflare Workers Builds cannot clone the repo, deploy with `wrangler` from GitHub Actions instead.
- **The Cloudflare account is shared with another project** (all slices). Free limits are per account: 100k requests/day; D1 5M rows read and 100k written per day. If either project exceeds a daily limit, both stop until midnight UTC. Keep D1 queries lean and batched, don't use KV, and never touch the other project's Workers, databases or secrets.
- **Workers Free CPU limit per request** (slice 1). If the gradebook or grading screen goes over it, render the grid on the client or move to Workers Paid.
- **Better Auth with D1 on Workers** (slice 2). Confirm that sessions and the Google provider work there before building on them.
- **Matching the university's numbers.** Compare one real final-grade report with the official system ([ADR 0001](adr/0001-round-only-at-the-end.md)).

## Later

- Import results from Nous (CSV first, then a push API).
- Email notifications when grades are published or amended.
