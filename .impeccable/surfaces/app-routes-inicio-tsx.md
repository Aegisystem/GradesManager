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

THESIS: GradesManager reads like the university's own grade record (the acta): an official navy masthead, documents laid on a grey desk, serif titles. Refuses both the bare white list and the generic soft-shadow dashboard.

OWN-WORLD: Grey desk (#f1f3f5) with white sheets and fichas (1px #dfe2e6, 8px radius, no shadows). Navy #1f3c6e masthead band with a drawn acta mark and white wordmark; navy also for the primary action and links. Source Serif 4 for page and ficha titles, subject names in small caps; Archivo for everything else, tabular figures. Dark: graphite desk, near-black sheets, deep-navy masthead.

STORY: The teacher sees each section as a ficha with what matters today (students, plan weight, next session) and opens it with one button; inside, the section's pages sit in the sidebar and the page is one sheet.

FIRST VIEWPORT: Masthead (mark + GradesManager left; initials, name in normal case and «Salir» right). «Tus grupos» in serif with the term under it and «Cargar grupos (MATR43)» right; fichas two across: code line, subject in serif small caps, a three-cell fact strip, one «Abrir» button.

FORM: Acta, chosen by the owner on 2026-12-04 from three directions (A of A/B/C). seed: none (unavailable)

FINISH: unreviewed and undocumented is unfinished; checked in light and dark, on a phone and a laptop, and DESIGN.md rewritten from the build.
