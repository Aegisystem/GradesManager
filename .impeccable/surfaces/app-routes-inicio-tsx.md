---
version: 1
slug: "app-routes-inicio-tsx"
primary_target: "app/routes/inicio.tsx"
related_targets: ["app/routes/entrar.tsx","app/routes/home.tsx","app/routes/privacidad.tsx","app/routes/terminos.tsx"]
---

# Signed-in shell: sign-in and home

Scope: `/entrar` (sign in with Google), `/inicio` (signed-in home: header, admin card, sections or the empty state), plus the public home and legal pages, which share the header and footer. Mode: Operate. Students on phones first; teachers and admin on laptops.

Job: sign in, see which sections you belong to, and get to your grades. Today nobody has sections yet, so the empty state "No estás inscrito en ningún grupo" is a real, frequent screen.

Constraints: Spanish UI; light and dark themes, both first-class; self-hosted fonts (no Google Fonts requests); every claim true today (sign-in exists, grades do not yet).

## Direction contract

THESIS: A grade book is a serious document. White paper, grey rules, one dark-blue accent; the interface recedes so the grades read at a glance.

OWN-WORLD: Sobrio institucional (chosen by the owner on 2026-12-04, replacing "Letrero de buseta"). See DESIGN.md.

FIRST VIEWPORT: A plain white header bar with the wordmark and the person's name plus «Salir». On /inicio: "Tus grupos", then one bordered panel per section (subject name as the title, code and group under it, links below a rule), the "Cargar más grupos" and admin panels, or the empty state panel "No estás inscrito en ningún grupo" with the signed-in email. On /entrar: one panel with the Google button and the consent line.

FINISH: checked in light and dark, on a phone and a laptop.
