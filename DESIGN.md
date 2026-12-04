---
name: GradesManager
description: Sábana de notas en línea. Sober and institutional, white and grey with one dark-blue accent.
colors:
  ground: "#ffffff"
  panel: "#ffffff"
  subtle: "#f3f4f6"
  ink: "#1b1f24"
  ink-muted: "#59616d"
  rule: "#dfe2e6"
  rule-strong: "#8b929c"
  accent: "#1f3c6e"
  accent-hover: "#162c52"
  accent-soft: "#eaf0f8"
  on-accent: "#ffffff"
  success: "#1c7a49"
  alert: "#b42318"
  ground-dark: "#131518"
  panel-dark: "#1a1d21"
  subtle-dark: "#22262b"
  ink-dark: "#e6e8eb"
  ink-muted-dark: "#a4abb5"
  rule-dark: "#2f343b"
  rule-strong-dark: "#6b737e"
  accent-dark: "#9dbaf0"
  accent-soft-dark: "#1f2a3b"
  on-accent-dark: "#0e1a2f"
  success-dark: "#6fcf97"
  alert-dark: "#ff8a80"
typography:
  page-title:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.25
  panel-title:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.25
  figure:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "'tnum' 1"
  body:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "'tnum' 1"
  label:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.43
rounded:
  none: "0px"
  sm: "4px"
  md: "6px"
spacing:
  stack-tight: "12px"
  gutter: "16px"
  gutter-wide: "20px"
  stack: "24px"
  footer-gap: "64px"
components:
  site-header:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    height: "56px"
  panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.panel-title}"
    rounded: "{rounded.md}"
    padding: "16px 20px"
  panel-accent:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.ink}"
    typography: "{typography.figure}"
    rounded: "{rounded.md}"
    padding: "16px 20px"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 20px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  button-secondary-hover:
    backgroundColor: "{colors.subtle}"
  field:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "48px"
  theme-picker:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink-muted}"
    rounded: "{rounded.md}"
    height: "36px"
---

# Design System: GradesManager

## Overview

A grade book is a serious document, so the interface looks like one: white paper, grey rules, one dark-blue accent, a clear sans. Nothing is decorative. The look is familiar on purpose, close to a well-made university or government form, so that students and teachers read it at a glance and trust it.

It replaced the earlier "Letrero de buseta" world (yellow livery band, red placards, Bungee lettering) in December 2026, at the owner's request: that world read as too playful for grades.

Mode: Operate everywhere. Students read their grades on phones; teachers grade and build the plan on laptops.

## Colors

### Accent

One dark blue (`accent`, #1f3c6e; #9dbaf0 in dark). It marks links, the primary button, focus, and the one thing that matters most to the person on a page: what a student needs to pass. It is never used for decoration or for headings.

### Neutral

White ground and panels, `subtle` grey for hovered or selected controls, `ink` for text, `ink-muted` for secondary text, `rule` for dividers and panel borders, `rule-strong` for control borders (3:1 against the ground) and table structure.

### Status

`alert` red for errors and failing states (attendance over 20 %, errors under fields). `success` green only on the border of a confirmation notice.

### Theme mapping

Light and dark are both first-class. The theme follows the system by default. The footer's **Tema** control (Claro / Oscuro / Sistema) overrides it for this browser: the choice is saved in `localStorage` and an inline script in `<head>` sets `data-theme` on `<html>` before the first paint, so there is no flash. "Sistema" removes the attribute. The dark values are written twice in `app/app.css`: once for `[data-theme="dark"]` and once inside the `prefers-color-scheme: dark` media query for `:not([data-theme="light"])`.

### Named Rules

- **One accent.** No second brand colour. Red and green are status, never decoration.
- **Strong rules are for controls and tables.** Panels and list dividers use the soft `rule`.

## Typography

Archivo Variable (self-hosted through Fontsource) at normal width for everything. Tabular numerals everywhere, so grades line up.

### Hierarchy

- Page title (panel heading level 1): 1.5rem on phones, 1.75rem from 640px, weight 600.
- Section and panel title: 1.125–1.25rem, weight 600.
- Figure: 2.25rem, weight 600, accent colour; only for what a student needs to pass.
- Body 1rem; labels and meta 0.875rem.

### Named Rules

- No eyebrows or kickers above headings. The section code and group go **under** the title, in muted text.
- No uppercase display lettering. Subject names show as the university writes them.

## Layout

Pages show as much as fits on one laptop screen; explanations are one line at most.

- **Inside a section** (every teacher page under `/grupos/:id`): `SectionShell`. From 1024px, a 13rem sidebar on the left holds «Tus grupos», the subject, code, group and term, and the section's pages (Sábana, Plan de evaluación, Asistencia, Lista de clase, Puntos ganados, Equipos, Monitores, Historial, Exportar); the page takes the rest of a 80rem frame. Below 1024px the pages become one scrolling row under the section name.
- **Home** (`/inicio`): one line per section in a bordered list, grouped by role, in a 56rem column on the same 80rem frame.
- **Student pages, sign-in and legal pages:** a single 48rem column, phone first.
- Side gutter 16px on phones, 24px from 640px.
- Wide pages lay related parts side by side from 1280px: activity data beside its rubric, the attendance schedule beside its sessions (sessions in two columns from 768px).

## Elevation & Depth

Flat. No shadows; separation comes from 1px rules and the white panel on the white ground with a grey border. The only overlay is the modal scrim behind the publish confirmation.

### Motion

None beyond the browser's own. On the student grades page, opening one activity dims the others to muted ink, as an instant colour swap.

## Shapes

6px radius on panels, buttons, fields and notices; 4px inside the theme picker. Table cells and grading-grid inputs stay square, like a spreadsheet.

## Components

### Page header

`PageHeader` in `app/components/section-shell.tsx`: the title (h1, 1.5rem, weight 600), at most one or two short muted lines under it for status, and the page's actions on the right (small outlined buttons, 36px). A rule under it. It replaces the big title panels; never put an explanatory paragraph in it.

### Inline forms

Adding or editing opens a one-line form in place, on a `subtle` grey ground, with «Agregar» / «Guardar» and «Cancelar». Nothing is open by default. In the plan, each period's header carries «+ Actividad» and «+ Grupo de actividades», equally visible, and «Editar»; each item is one row (name, rubric state, Calificar, weight, actions), a group's activities indented under it.

### Panel

`app/components/panel.tsx`. Now only on the student, sign-in and confirmation screens. A bordered white panel: the title (h1 or h2), an optional code line under it (`22A57 · GR 01`), then the content below a rule. `accent` gives the header the soft blue fill and the border the accent colour; `figure` shows a number large under the title. Only the "Para pasar" panel on the student grades page uses `accent`.

### Site header

A 56px white bar with a bottom rule: the wordmark "GradesManager" in ink, semibold; on the right the person's name in muted text and «Salir» as an accent link.

### Footer

Legal links in muted text and the **Tema** picker: a small segmented control of three buttons with `aria-pressed`.

### Buttons

- Primary: filled accent, white text, 48px. One per form.
- Secondary: white with a strong rule, 44px; grey fill on hover.
- Text links are accent and underlined.

### Tables (Sábana and grading grid)

1px rules, strong rule under the header row and between periods, a sticky name column with a strong right edge. Numbers right-aligned and tabular. The wrapper has a soft rule and the 6px radius.

### Student grades line

Activities in a period hang from a thin vertical rule with a small circle per activity: filled when graded, hollow when pending.

## Do's and Don'ts

### Do:

- Keep one accent and use it for what the person should act on.
- Check every screen in light and dark, on a phone and on a laptop.
- Keep grades in tabular numerals, right-aligned in tables.

### Don't:

- Bring back placards, painted lettering, livery colours or entrance animations.
- Add shadows, gradients, or coloured side borders.
- Put a label above a heading.
