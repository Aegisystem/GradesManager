# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Students** of Universidad de Ibagué courses check their own published grades, mostly on their phones: the grade per activity, the criterion breakdown, the teacher's feedback, their current grade, what they need to pass, and their absences.
- **Teachers** run their sections on a laptop: load the class list (MATR43), build the evaluation plan, grade each activity in an Excel-like grid, take attendance, and publish.
- **Teaching assistants** (monitores) grade the activities assigned to them and take attendance, on a laptop.
- **The admin** (the teacher who runs the app) invites teachers and sets term dates.

## Product Purpose

GradesManager replaces the teacher's grade spreadsheet. Teachers grade and publish in one place, and each student sees only their own published grades by signing in with Google. Success: a teacher runs a full term (2027A onward) without the spreadsheet, and students stop asking for their grades by email.

## Positioning

Every change to a published grade is recorded with who made it, when, the old and new value, and the reason, and the student sees that history. Grades are computed the way the teacher already grades: categories, rubrics with weighted criteria, late submissions, teams and bonus points.

## Operating Context

- Only for Universidad de Ibagué: rosters come from the university's MATR43 report, sections have grading periods (cortes, 3 by default), and a student fails a section with more than 20% unexcused absences.
- The official grade is the one the teacher reports in the university's academic system; GradesManager exports it with 2 decimals.
- Students sign in with any Google account; access comes only from their role in each section.

## Capabilities and Constraints

- Domain terms are defined in `CONTEXT.md` (code in English, UI in Spanish); decisions in `docs/adr/`.
- Runs on Cloudflare's free plan, in an account shared with another project: lean requests, no file storage.
- The repository is public: no real student data anywhere in it.
- Not yet decided: integration with the teacher's assessment platform (Nous), email notifications.

## Brand Commitments

- Name: **GradesManager**. An independent product with its own identity, not the university's; the university appears only as the source of class lists.
- UI language: Spanish (Colombia). Voice: plain and direct, per the project's writing rules.

## Evidence on Hand

- No logo, imagery, testimonials or usage data exist yet. Do not fabricate them.
- Real grade sheets and class lists exist only on the teacher's machine and must never be used in the UI, repository or screenshots.

## Product Principles

1. A student sees only their own grades, and can always tell how a grade was computed and whether it changed.
2. Grading must be as fast as the spreadsheet it replaces.
3. Nothing published is silently changed: every change has a reason and an author.
4. Collect the least personal data needed (no ID numbers, phones, OAuth tokens or IP addresses).

## Accessibility & Inclusion

- Student screens must work well on small phones and slow mobile connections.
- No product-specific standard was set beyond that.
