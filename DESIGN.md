---
name: GradesManager
description: Sábana de notas en línea. The Acta world: a navy masthead, white sheets and fichas on a grey desk, serif titles and subject names in small caps.
colors:
  ground: "#f1f3f5"
  panel: "#ffffff"
  subtle: "#f5f6f8"
  ink: "#1b1f24"
  ink-muted: "#59616d"
  rule: "#dfe2e6"
  rule-strong: "#8b929c"
  accent: "#1f3c6e"
  accent-hover: "#162c52"
  accent-soft: "#eaf0f8"
  on-accent: "#ffffff"
  masthead: "#1f3c6e"
  on-masthead: "#ffffff"
  success: "#1c7a49"
  alert: "#b42318"
  ground-dark: "#0f1114"
  panel-dark: "#181b1f"
  subtle-dark: "#20242a"
  ink-dark: "#e6e8eb"
  ink-muted-dark: "#a4abb5"
  rule-dark: "#2c3138"
  rule-strong-dark: "#6b737e"
  accent-dark: "#9dbaf0"
  accent-hover-dark: "#bcd0f5"
  accent-soft-dark: "#1c2738"
  on-accent-dark: "#0e1a2f"
  masthead-dark: "#15253f"
  success-dark: "#6fcf97"
  alert-dark: "#ff8a80"
typography:
  display:
    fontFamily: "Source Serif 4 Variable, Georgia, serif"
    fontSize: "2.125rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  page-title:
    fontFamily: "Source Serif 4 Variable, Georgia, serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  section-title:
    fontFamily: "Source Serif 4 Variable, Georgia, serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.4
  subject:
    fontFamily: "Source Serif 4 Variable, Georgia, serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.375
    letterSpacing: "0.01em"
    fontVariant: "small-caps"
  code-line:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "0.08em"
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
  lg: "8px"
  full: "9999px"
spacing:
  stack-tight: "12px"
  gutter: "16px"
  gutter-wide: "24px"
  ficha-gap: "20px"
  group-gap: "40px"
components:
  masthead:
    backgroundColor: "{colors.masthead}"
    textColor: "{colors.on-masthead}"
    height: "60px"
  sheet:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "28px 32px"
  ficha:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.subject}"
    rounded: "{rounded.lg}"
    padding: "20px 24px"
  panel:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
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
  button-open:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "36px"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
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

**Acta.** The interface looks like the university's grade record (the *acta de calificaciones*): a navy band across the top, white sheets laid on a grey desk, titles set in a book serif, the subject's name in small caps under a tracked code line, as a registrar would print it. It stays serious and familiar, but it has a face: you can tell it is GradesManager from any screen.

It replaced the plain white "sober" look in December 2026, which the owner found flat and odd (header and content on different widths, names in capitals, four identical links per group). Before that, the playful "Letrero de buseta" world was dropped as too loud for grades.

Mode: Operate everywhere. Students read their grades on phones; teachers grade and build the plan on laptops.

## Colors

### Accent

One institutional navy (`accent`, #1f3c6e; #9dbaf0 in dark). It fills the masthead (`masthead`, a darker #15253f in dark), the primary and «Abrir» buttons, the code lines above subject names, links and focus, and the one figure that matters most to a student: what they need to pass.

### Neutral

The `ground` is a light grey desk (#f1f3f5); pages, fichas and panels are white `panel` sheets on it. `subtle` grey for hover and inline forms, `ink` for text, `ink-muted` for secondary text, `rule` for sheet borders and dividers, `rule-strong` for control borders (3:1) and table structure.

### Status

`alert` red for errors and failing states (attendance over 20 %, a plan that does not add up to 100 %). `success` green only on the border of a confirmation notice.

### Theme mapping

Light and dark are both first-class. The theme follows the system by default. The masthead's **Tema** control (Claro / Oscuro / Sistema) overrides it for this browser: the choice is saved in `localStorage` and an inline script in `<head>` sets `data-theme` on `<html>` before the first paint, so there is no flash. "Sistema" removes the attribute. The dark values are written twice in `app/app.css`: once for `[data-theme="dark"]` and once inside the `prefers-color-scheme: dark` media query for `:not([data-theme="light"])`. The `theme-color` meta matches the masthead in each scheme.

### Named Rules

- **One accent.** Navy is the only brand colour. Red and green are status, never decoration.
- **Sheets on a desk.** Content always sits on a white sheet with a soft `rule` border and an 8px radius; the grey ground shows around it. No shadows.

## Typography

Two self-hosted families (Fontsource): **Source Serif 4** (variable, optical size) for titles and subject names; **Archivo** for everything else. Tabular numerals everywhere, so grades line up.

### Hierarchy

- Home title («Tus grupos» / «Tus materias»): serif, 2–2.125rem, weight 600.
- Page title (`PageHeader`, student panel h1): serif, 1.75rem, weight 600.
- Section titles (h2 on a page, «Corte 1 · 80 %»): serif, 1.125–1.25rem, weight 600.
- Subject name: serif, small caps, 1.375–1.5rem on fichas, 1.125rem in the sidebar.
- Code line: Archivo 0.75rem, weight 600, tracked 0.08em, in accent: `22A57 · GRUPO 01 · 2027A`.
- Figure: Archivo 2.25rem, weight 600, accent; only for what a student needs to pass.
- Body 1rem; labels and meta 0.875rem; fact labels 0.75rem muted.

### Named Rules

- **Names in normal case.** Names of people and subjects come in capitals from MATR43 and Google; `displayName()` (`app/lib/display-name.ts`) turns them to title case, Spanish connectors in lowercase, roman numerals kept. Subjects then use true `small-caps`, so the capitals stay full height and the rest are small capitals.
- **The code line is the only label above a heading.** It identifies the section; no other eyebrows or kickers.
- Small labels inside tables and forms stay in Archivo.

## Layout

Pages show as much as fits on one laptop screen; explanations are one line at most. Masthead, content and footer share one left edge.

- **Home** (`/inicio`): an 80rem frame. Title and «Periodo 2027A · 3 grupos» on the left, «Administración» and «Cargar grupos (MATR43)» outlined on the right. Then fichas, two per row from 1024px, 20px apart; group headings («Grupos que dictas», …) only when the person has more than one kind.
- **Inside a section** (every teacher page under `/grupos/:id`): `SectionShell`. From 1024px a 13rem sidebar on the desk holds «Tus grupos», the code line, the subject in small caps, and the section's pages; the page itself is one white sheet in the rest of the 80rem frame. Below 1024px the pages become one scrolling row under the section name.
- **Student pages, sign-in and legal pages:** a single 48rem column, phone first.
- Side gutter 16px on phones, 24px from 640px.
- Wide pages lay related parts side by side from 1280px: activity data beside its rubric, the attendance schedule beside its sessions.

## Elevation & Depth

Flat. Separation comes from the white sheet on the grey desk and 1px rules. The only overlay is the modal scrim behind the publish confirmation.

### Motion

None beyond the browser's own, plus a colour change on ficha borders and buttons on hover. On the student grades page, opening one activity dims the others to muted ink, as an instant colour swap.

## Shapes

8px radius on sheets and fichas, 6px on panels, buttons, fields and notices, 4px inside the theme picker, a full circle for the initials avatar. Table cells and grading-grid inputs stay square, like a spreadsheet.

## Components

### Masthead

`SiteHeader` in `app/components/site-header.tsx`: a 60px navy band. On the left the Acta mark (a drawn sheet with a folded corner and ruled lines, `ActaMark`) and the wordmark in white; on the right the **Tema** picker (three drawn icons: sun, moon, screen; each named for screen readers and in its tooltip; the chosen one on a translucent white fill), then the person's initials in a translucent circle and their name in normal case (both hidden on phones, to make room) and «Salir» underlined in white. `wide` gives it the 80rem frame of home and section pages; otherwise 48rem.

### Ficha (home)

A white sheet per section. Top: the code line and the subject in small caps, with one navy **«Abrir»** button on the right that goes to the Sábana; the button's link is stretched over the whole ficha, so any part of it opens the section. Under a rule, a strip of three facts with vertical rules between them: **Estudiantes**, **Plan** (the plan's total, in alert red when it is not 100 %), **Próxima sesión** («lun 15 feb», «Hoy», or «Sin sesiones» muted). On phones the third cell is wider. Teaching-assistant fichas list «Calificar …» as outlined buttons; enrolled fichas show the teacher and a «Ver notas» button.

### Section sidebar and sheet

`SectionShell` in `app/components/section-shell.tsx`. The active page is a white pill with a soft ring; others are muted and turn white on hover. The page content sits in one white sheet (28px × 32px padding on laptops).

### Page header

`PageHeader`: the serif title, at most one or two short muted lines under it for status, and the page's actions on the right (small outlined buttons, 36px). A rule under it. Never an explanatory paragraph.

### Inline forms

Adding or editing opens a one-line form in place, on a `subtle` grey ground, with «Agregar» / «Guardar» and «Cancelar». Nothing is open by default. In the plan, each period's header carries «+ Actividad» and «+ Grupo de actividades», equally visible, and «Editar»; each item is one row, a group's activities indented under it.

### Panel

`app/components/panel.tsx`, on the student, sign-in and confirmation screens. A bordered white panel: an optional code line above the title (and then the title in small caps, as on the fichas), the serif title (h1 or h2), then the content below a rule. `accent` gives the header the soft blue fill and the border the accent colour; `figure` shows a number large under the title. Only the "Para pasar" panel on the student grades page uses `accent`.

### Footer

Legal links in muted text. The **Tema** picker lives in the masthead.

### Buttons

- Primary: filled navy, white text, 48px. One per form.
- «Abrir» on a ficha: filled navy, 36px, with an arrow.
- Secondary: white with a strong rule, 40px; grey fill on hover.
- Text links are accent and underlined.

### Tables (Sábana and grading grid)

1px rules, strong rule under the header row and between periods, a sticky name column with a strong right edge. Student names in normal case. Numbers right-aligned and tabular. The wrapper has a soft rule and a 6px radius.

### Rubric editor (activity page)

The rubric comes first on an activity's page, full width; the activity's own data follows below. Under the heading, the total in one line (alert red until it is 100 %) and a weight bar: one navy segment per criterion with its name and weight, the missing share as an empty stretch, everything alert red past 100 %. The bar is decoration for sighted readers; the rows say the same in text.

Criteria are rows like the evaluation plan's: name · how it is graded · weight · «Editar», which opens the same form in place on a grey wash, with «Borrar» apart below it. The form to add one is always at the bottom, on the grey wash: name, weight (it starts at what is missing), and «Se califica» as a two-way switch, «De 0 a 5» or «Por puntos» (points ask «sobre __ puntos» beside it). With no criteria, it offers «Una sola nota de 0 a 5»; when the weights do not add up, «Repartir el 100 % por igual». Once published, rows are read-only and only the weights change, with a reason.

### Student grades line

Activities in a period hang from a thin vertical rule with a small circle per activity: filled when graded, hollow when pending.

### Exports (Excel and PDF)

Both files come from one model (`app/lib/export/document.ts`), so they say the same thing. They print like an acta:

- **Head.** The PDF opens with a navy masthead: the mark, «GradesManager» and when it was made. Excel skips the masthead. Then the code line in navy small caps, the title in the serif, facts in muted text, and warnings in bold alert red.
- **Table.** A navy header row with white labels, plus a second line for a weight or a scale. Bands above it name periods and groups, on the pale blue wash. Rows have hairline rules and no grid. The column the document is about (the period's grade, the definitiva) is bold on the grey wash. A failing definitiva is red; «No cuenta» and «Pendiente» are muted. A grade missing parts is italic in Excel and ends in `*` in the PDF; the legend under the table says what `—` and `*` mean.
- **Fonts.** The PDF embeds the app's fonts (Source Serif 4 and Archivo) from `public/fonts/pdf`, cut down to Latin. Excel cannot embed fonts, so it uses Georgia and Calibri.
- **Where.** The «Exportar» page lists every document. The Sábana and Calificar also carry «Excel» and «PDF» buttons in their header for what is on screen. A student's Notas page has only «Descargar en Excel», for their own published grades: the PDF reads like an official record, so it stays with the teacher.
- **Pages.** A4, one page wide. The header row repeats on every page, and so do the student columns when a table is too wide. In Excel those columns and the header stay frozen. Later PDF pages carry a navy hairline with the document's name. Each period of the Sábana starts on its own page. Reports to hand in (a period's grades, the definitivas) end with a signature line for the teacher.

## Do's and Don'ts

### Do:

- Keep one accent and use it for what the person should act on and for the section's identity (code line, masthead).
- Put every page on a white sheet over the grey desk.
- Check every screen in light and dark, on a phone and on a laptop.
- Show names in normal case with `displayName()`.

### Don't:

- Bring back placards, painted lettering, livery colours or entrance animations.
- Add shadows, gradients, or coloured side borders.
- Put several links per group on home: the sidebar holds the section's pages.
- Put any label above a heading other than the section's code line.
