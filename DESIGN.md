---
name: GradesManager
description: Sábana de notas en línea, painted as an enamel bus-route sign.
colors:
  enamel-yellow: "#f5c518"
  enamel-red: "#d62718"
  enamel-green: "#177a3f"
  enamel-blue: "#1d4fa6"
  sign-black: "#151515"
  paper-white: "#ffffff"
  ink-muted: "#4a4a4a"
  rule: "#d6d6d6"
  graphite: "#17181a"
  graphite-panel: "#202124"
  chalk: "#f2f2f0"
  chalk-muted: "#bdbdb8"
  rule-dark: "#3a3b3e"
  alert: "#b3200f"
  alert-dark: "#ff8a80"
typography:
  route:
    fontFamily: "Bungee, Archivo Variable, sans-serif"
    fontSize: "clamp(1.75rem, 7vw, 2.5rem)"
    fontWeight: 400
    lineHeight: 1
  wordmark:
    fontFamily: "Bungee, Archivo Variable, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 400
    lineHeight: 1.4
  headline:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1.2
    fontVariation: "'wdth' 90"
  destination:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.95rem"
    fontWeight: 800
    letterSpacing: "0.04em"
    fontVariation: "'wdth' 85"
  title:
    fontFamily: "Archivo Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.4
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
spacing:
  stack-tight: "12px"
  gutter: "16px"
  gutter-wide: "24px"
  stack: "24px"
  footer-gap: "64px"
components:
  placard-red:
    backgroundColor: "{colors.enamel-red}"
    textColor: "{colors.paper-white}"
    typography: "{typography.route}"
    rounded: "{rounded.none}"
    padding: "14px 16px 16px"
  placard-green:
    backgroundColor: "{colors.enamel-green}"
    textColor: "{colors.paper-white}"
    typography: "{typography.route}"
    rounded: "{rounded.none}"
    padding: "14px 16px 16px"
  placard-blue:
    backgroundColor: "{colors.enamel-blue}"
    textColor: "{colors.paper-white}"
    typography: "{typography.route}"
    rounded: "{rounded.none}"
    padding: "14px 16px 16px"
  placard-blank:
    backgroundColor: "{colors.sign-black}"
    textColor: "{colors.enamel-yellow}"
    typography: "{typography.route}"
    rounded: "{rounded.none}"
    padding: "14px 16px 16px"
  placard-panel:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.sign-black}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "16px"
  livery-band:
    backgroundColor: "{colors.enamel-yellow}"
    textColor: "{colors.sign-black}"
    typography: "{typography.wordmark}"
    height: "64px"
  button-primary:
    backgroundColor: "{colors.sign-black}"
    textColor: "{colors.paper-white}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
    padding: "0 24px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.enamel-red}"
    textColor: "{colors.paper-white}"
  button-google:
    backgroundColor: "#ffffff"
    textColor: "#1f1f1f"
    rounded: "{rounded.none}"
    padding: "0 16px"
    height: "48px"
    width: "100%"
  button-google-hover:
    backgroundColor: "#f2f2f2"
  button-google-dark:
    backgroundColor: "#131314"
    textColor: "#e3e3e3"
  button-google-dark-hover:
    backgroundColor: "#1f1f20"
---

# Design System: GradesManager

## Overview

**Creative North Star: "Letrero de buseta"**

Every section of a course is a bus route, and the screen is the painted enamel sign in the windshield. The route code is lettered large in Bungee on a flat enamel plate, the destination runs under it in condensed, tracked Archivo capitals, and a plain panel hangs below the plate carrying the working content. The header is the yellow livery band of the bus itself, with the painted wordmark and a blue-over-green double pinstripe underneath. It refuses the learning-platform default of white cards with a blue progress bar.

The system is operate-mode and phone-first: one column, full-width placards stacked with even gaps, small text kept legible, every tap target at least 44px. Colour is enamel paint, so it is flat, saturated and constant: placards keep their enamel colours in both themes, and only the ground, ink and rules flip between light and dark. Both themes are mandatory on every screen; the light theme is never optional. Depth comes from 1px rules and colour blocks, never from shadows or rounding.

UI copy is Spanish (Colombia), plain and direct.

**Key Characteristics:**
- Enamel placards: Bungee route lettering on a flat colour plate, destination line under it, panel hanging below.
- Yellow livery band header with a 6px blue-over-green pinstripe.
- Square corners, no shadows, 1px rules everywhere.
- Light and dark themes for every screen; enamel colours identical in both.
- One authored motion: the first placard on a page drops 8px into place.

## Colors

Four enamel paints on a neutral ground that flips between white and graphite.

### Primary
- **Livery Yellow** (enamel-yellow): the header band, the lettering on a blank placard, text selection, and the focus ring in dark theme. Always carries sign-black text when it is a background.
- **Route Red** (enamel-red): the placard for a section route and for public destinations (home, sign-in), the primary button's hover, list markers in legal text, and the text caret.

### Secondary
- **Admin Green** (enamel-green): the administration route's placard only; also the lower band of the pinstripe.

### Tertiary
- **Next-Stop Blue** (enamel-blue): reserved for "what's next for you". Its one content use is the student's next-stop placard on the grades page, which paints the average still needed to pass; the other blue is the upper band of the livery pinstripe, which is part of the painted bus, not a content signal.

### Neutral
- **Sign Black** (sign-black): ink in light theme, the blank (unlit) placard in both themes, the hard rule under the yellow band in both themes, the primary button fill in light theme, the focus ring in light theme.
- **Paper White** (paper-white): ground and panel in light theme; lettering on red, green and blue placards in both themes.
- **Muted Ink** (ink-muted): secondary copy in light theme (consent line, footer links, the "Entraste como" note).
- **Hairline Grey** (rule): the soft 1px rule above the footer in light theme.
- **Graphite** (graphite): ground in dark theme.
- **Graphite Panel** (graphite-panel): the panel hanging below a placard in dark theme.
- **Chalk** (chalk): ink and the strong rule (placard outlines) in dark theme; the primary button fill in dark theme.
- **Chalk Muted** (chalk-muted): secondary copy in dark theme.
- **Dark Hairline** (rule-dark): the soft rule in dark theme.
- **Alert** (alert, token `--alert`): error text. #b3200f in light theme (a deeper red than Route Red, for small-text contrast on white) and #ff8a80 in dark theme, where Route Red on graphite is too dim to read.

### Theme mapping
The code exposes roles, not paints: `ground`, `panel`, `ink`, `ink-muted`, `rule`, `rule-strong`, `focus`, `on-enamel`, `on-yellow`. Light: ground and panel paper-white, ink and rule-strong sign-black, focus sign-black. Dark (prefers-color-scheme): ground graphite, panel graphite-panel, ink and rule-strong chalk, ink-muted chalk-muted, rule rule-dark, focus enamel-yellow. The four enamels, on-enamel (paper-white) and on-yellow (sign-black) never change.

### Named Rules
**The Enamel Holds Rule.** Placard plates and the livery band keep the same paint in light and dark. Only ground, panel, ink and rules flip.

**The Route Colour Rule.** A placard's colour says what kind of route it is: red for a section or public destination, green for administration, blue for what's next, blank (sign-black with yellow lettering) for "no route". Never choose a tone for decoration. An action taken inside a section route keeps the section's red, even when it is destructive: the "PUBLICAR" confirmation is a red placard because publishing happens on a section, and the danger is carried by the copy and an Alert-bordered statement, never by a new plate colour.

**The Reserved Blue Rule.** Blue as a content signal means only "what's next for you". The pinstripe is the one place blue appears as livery.

## Typography

**Display Font:** Bungee (self-hosted, latin 400), falling back to Archivo Variable
**Body Font:** Archivo Variable with the width axis (self-hosted), falling back to ui-sans-serif, system-ui

**Character:** Bungee is the sign painter's lettering, blocky and vertical-metric, used only where something is painted on the bus. Archivo does the reading, narrowed with its width axis for headings and destination lines so they feel like signage without becoming a second display face. Numbers are tabular everywhere, because grades line up.

### Hierarchy
- **Route** (Bungee 400, clamp(1.75rem, 7vw, 2.5rem), line-height 1): the route code on a placard ("NOTAS", "ENTRAR", "ADMIN", "SIN RUTA"). An optional suffix sits on the same line at 0.6em after a middle dot. A route may be a number, as a bus route is: the next-stop placard paints the needed average ("1,13") as its route.
- **Wordmark** (Bungee 400, 1.125rem on phones, 1.25rem from 640px): "GradesManager" in the livery band, links home.
- **Headline** (Archivo 800, 1.5rem on phones and 1.875rem from 640px, width 90%): the page heading outside placards ("Tus grupos", legal page titles).
- **Destination** (Archivo 800, 0.95rem, uppercase, 0.04em tracking, width 85%): the line under the route. Route and destination share one heading element.
- **Period heading** (Archivo 800, 1.25rem on phones and 1.5rem from 640px, width 90%): the "Corte N" heading above each route on the student grades page; the headline's voice one step down.
- **Grade figure** (Archivo 800, 1.75rem, line-height 1, width 90%): a published grade at a route stop, right-aligned, and the accumulated grade in a placard's Acumulado row. Pending stops show "Pendiente" in muted ink at body weight 600 instead of a figure.
- **Title** (Archivo 700, 1.25rem): legal section headings.
- **Body** (Archivo 400, 1rem; 1.125rem for the home lede): panel copy, capped at 60ch on home and 70ch on legal pages (legal body at line-height 1.625).
- **Label** (Archivo 600, 0.875rem): header actions, footer links, consent line, button text sits at 1rem 600.

### Named Rules
**The Painted Letters Rule.** Bungee appears only where the bus is painted: placard route codes and the wordmark. A figure painted as a placard's route (the needed average on the next-stop placard) is a route number and counts as painted; the same figure anywhere else is Archivo. Everything that is read, including page headings, grade figures and table cells, is Archivo.

**The Tabular Rule.** Numerals are tabular across the whole document (`font-variant-numeric: tabular-nums` on the root).

## Layout

A single centred column. Content pages cap at 48rem (768px); the sign-in page narrows to 28rem (448px) so the sign-in placard reads as one object. Page gutters are 16px on phones and 24px from 640px. The header band is 64px tall with its contents on the same 48rem column. Main content starts 40px below the pinstripe on phones and 64px from 640px (32px / 48px on the signed-in home, which leads with a page heading). Placards stack full width with 24px between them; inside a panel, blocks stack 12px apart. The footer sits 64px below the content, separated by a soft 1px rule, links wrapping with 24px horizontal and 8px vertical gaps.

**The Wide Page Exception.** Pages whose subject is a table wider than a phone, the grading grid and the gradebook, widen to 72rem (1152px, `max-w-6xl`): the header band, the main column and the footer all switch to the wide column together, so everything on the page shares one left edge. On a wide page the placard and the publish bar still cap at 48rem, aligned to that left edge; only the table runs the full width, scrolling sideways inside its own 1px strong-rule frame. Every other page keeps the 48rem column.

Breakpoint: one, at 640px (Tailwind `sm`), which widens gutters, placard padding (16px to 20px horizontally) and heading sizes. Nothing reflows into columns.

**The 44px Rule.** Every tap target in the header ("Entrar", "Salir") is at least 44px tall, padded 8px horizontally with a matching negative margin so the visible alignment does not shift. Buttons are 48px tall.

## Elevation & Depth

Flat. There are no shadows anywhere: the Tailwind shadow and radius scales are cleared in the theme, so the utilities do not exist. Depth is conveyed by colour blocks (the enamel plate above the panel) and 1px rules: a strong rule (ink colour) outlines every placard and divides plate from panel, a hard sign-black rule closes the yellow band, and a soft rule sets off the footer.

### Named Rules
**The Painted Metal Rule.** Nothing floats. If two surfaces need separating, draw a 1px rule or change the paint.

The one surface that sits above the page is the modal confirmation for an irreversible action (the native dialog behind "Publicar notas…"). It is still a placard with no shadow: the page behind is covered by a flat black scrim at 60% opacity (`rgb(0 0 0 / 0.6)`), so the separation is a change of paint, not a lift.

### Motion
One authored motion: the first placard on a page drops in from 8px above and settles (420ms, cubic-bezier(0.16, 1, 0.3, 1)). It moves position only and is visible from the first frame, never faded in. It runs only under `prefers-reduced-motion: no-preference`. Only one placard per page gets it. Hover changes are instant colour swaps, and so is the route dimming on the student grades page: when one stop is open, the others swap to muted ink with no transition.

## Shapes

Square corners throughout (0px; the radius scale is removed). Borders are always 1px solid. The only non-rectangular geometry is the pinstripe: two 3px horizontal bands (blue over green) drawn with hard colour stops, which is the one gradient in the system and is not a soft fade.

## Components

### Placard (signature)
The route sign. A section outlined by a 1px strong rule, made of a plate and an optional panel.
- **Plate:** enamel tone background, padding 14px top, 16px bottom, 16px sides (20px from 640px). Holds the route in Bungee and the destination in condensed capitals, 8px apart, inside one heading (h1 when it is the page's main subject, otherwise h2).
- **Tones:** red (section or public destination), green (administration), blue (what's next for this person), blank (sign-black plate, yellow lettering: an unlit sign that is not a section route — the "SIN RUTA" empty state and the teacher's "DOCENTE" sign for loading class lists). Tone colours are identical in both themes.
- **Panel:** panel-colour background, ink text, 1px strong rule above, 16px padding (20px sides from 640px), blocks 12px apart. Holds explanation, actions, and forms.
- **Entrance:** the drop-in motion, on the first placard of a page only.

### Acumulado row (student grades)
The student's standing, at the top of the red section placard's panel, before the "Solo tú ves estas notas" note.
- **Row:** one baseline-aligned, wrapping line: "Acumulado" in weight 600, the accumulated grade as a grade figure (Archivo 800, 1.75rem, width 90%), then "de 5,00 · N % evaluado" in muted ink. The percent sign is held to its number with a no-break space. 12px between the three parts.
- **Standing lines:** at most one plain line under the row, weight 600, no colour or border: "Ya alcanzaste 3,00 con lo evaluado." when the pass is secured, or "Con lo evaluado hasta ahora ya no es posible llegar a 3,00." when it is out of reach. When the plan does not add up to 100 %, a body-weight line says the needed average appears once it does. None of these lines shows for a withdrawn student or before anything is published.

### Next-stop placard (student grades)
The one shipped blue placard, directly under the section placard (24px gap) and only when the student still needs something to pass.
- **Route:** the needed average, painted in Bungee as the route ("1,13").
- **Destination:** "PARA PASAR: PROMEDIO EN EL N % QUE FALTA".
- **Panel:** one sentence explaining the average is weighted by each remaining activity.
- **Never** shown in the reached, unreachable or plan-incomplete states, and never for a withdrawn student. It takes no entrance motion; the section placard above it has it.

### Route (signature, student grades)
A grading period drawn as a bus route, one stop per published activity, under a "Corte N" period heading.
- **Line:** a 1px strong-rule vertical line that runs from the centre of the first stop to the centre of the last stop. A route with a single stop has no line.
- **Stop:** an 11px square with a 1px ink border, sitting on the line, its centre 27.5px below the top of its row. Filled with ink when the activity is graded; hollow (ground fill) when it is pending. Fixed size: stops never scale with the grade.
- **Row:** activity name in bold, category and an underlined "Ver detalle" / "Ocultar detalle" in 0.875rem below it, the grade figure right-aligned. Rows are at least 64px tall and divided by soft 1px rules; 20px left padding (24px from 640px) clears the line.
- **Detail:** each stop is a native disclosure that opens in place to the rubric (criterion, weight, value in a list of soft-ruled rows), the teacher's observation, the brief link and the publication date. All stops share one disclosure group, so only one is open at a time.
- **Dimming:** while a stop is open, every other stop on the page, its square and its text, steps back to muted ink. Instant swap, no fade.

### Publish bar and confirmation
The teacher's way to release an activity's grades, at the foot of the grading grid. A panel-filled box with a 1px strong-rule border, the same 48rem column as the content.
- **Unpublished:** a bold "Sin publicar" title over a muted one-line explanation, with the primary "Publicar notas…" button on the right (wrapping below on phones). The ellipsis says a confirmation follows.
- **Blocked:** when the plan or the rubric does not add up to 100 %, the button is withheld and a strip below a soft 1px rule carries the reason in Alert, weight 600, 0.875rem, with an underlined link to the screen that fixes it.
- **Published:** the bar is replaced by a Notice ("Publicada. …") that takes focus after publishing.
- **Confirmation:** a native modal dialog, at most 34rem wide with 1rem clearance on each side, over the black 60% scrim. Its content is a red placard: route "PUBLICAR", destination the activity name, the panel holding what students will see, the pending count, and the irreversibility statement. That statement is the only bold block, set inside a 1px Alert border with 12px by 8px padding. Actions sit at the end, right-aligned from 640px and stacked on phones with the primary first: a 48px secondary "Cancelar", which takes focus when the dialog opens, and the primary "Sí, publicar".

### Gradebook table ("Sábana")
The teacher's whole-section grade sheet, on a wide page under a red placard (destination "SÁBANA DE NOTAS"). It shares its frame and sticky column with the grading grid.
- **Frame:** a 1px strong-rule border, scrolling sideways inside itself; a focusable region labelled with the section. Table text 0.875rem; cells padded 8px by 8px (12px sides for the name and the two final columns).
- **Header, three rows on the panel fill, bottom-aligned:** first the period and its weight ("Corte 1 · 30 %") in Archivo 800 at width 90%, the period heading's voice; then each category and its weight in weight 600; then each activity as an underlined link to its grading grid, 0.75rem, with "sin publicar" under it in muted ink at normal weight when it is unpublished. Each category ends in its own grade column, each period in a period-grade column, and the sheet ends with "Acumulado" and "Definitiva". Soft rules between header rows; a strong rule closes the header.
- **Edges:** a strong 1px vertical rule at every period edge (and before Acumulado), a soft 1px rule at every category edge. Body rows are divided by soft rules.
- **Weight ladder:** activity cells regular, category cells 600, period cells 700, Acumulado 700 with "N % evaluado" under it in 0.75rem muted ink, Definitiva 800 at 1rem.
- **Grade cell:** right-aligned, tabular. Every cell reserves a fixed 0.6em trailing slot for the "*" marker (faltan notas, also given to screen readers as text), so decimals align down a column whether or not the marker is present. A muted "—" marks no grade.
- **Legend:** one 0.875rem muted line under the table, explaining "—" and "*". It shows only when the table does; an empty roster or a plan with no activities shows a muted sentence instead.

### Sticky name column (grading grid and gradebook)
The student column stays put while grades scroll under it. It is panel-filled and draws its own 1px strong right edge with a pseudo-element pinned to its right side, so scrolled cells never slide under it unruled. It has no shadow: the edge is a rule, as everywhere else. The name sits in weight 600 with the student code under it in 0.75rem muted ink.

### Back link
The way back to the page above, at the top of a page, 16px above the placard. Archivo 600, 0.875rem, underlined, 44px tap target, led by a drawn arrow: a 16px SVG with a 1.75 stroke and square caps in the current text colour, 6px from the label. It is shared by every page that has a parent; the arrow is never a text glyph.

### Buttons
- **Shape:** square (0px), 1px strong-rule border, 48px tall.
- **Primary:** ink fill with ground-colour text (sign-black on white in light; chalk on graphite in dark), Archivo 600, 24px horizontal padding, no underline. Lives inside a placard panel.
- **Hover:** swaps to Route Red with white text, instantly.
- **Focus:** 2px solid focus-colour outline, 3px offset (sign-black in light, yellow in dark), shared by every link and control.
- **Google sign-in:** follows Google's own sign-in branding instead of the house palette, on purpose: full width, 48px, 1px grey border (#747775 light, #8e918f dark), white or near-black fill, the four-colour "G" mark at 20px, label "Entrar con Google". This is the only component allowed off-palette.

### Navigation
- **Header:** the yellow livery band (64px) closed by a 1px sign-black rule, then the 6px pinstripe. Wordmark left; on the right either "Entrar" (signed out) or the person's name, truncated, plus "Salir" (signed in). Header links and buttons are 0.875rem, weight 600, underlined, 44px tap targets.
- **Footer:** a row of muted links ("Inicio", "Política de privacidad", "Términos de uso") above a soft 1px rule, not underlined, turning to full ink on hover.

### Inline text
- **Links in copy:** ink colour, 1px underline offset 0.2em.
- **Errors:** an alert paragraph in weight 600, in the Alert colour (#b3200f light, #ff8a80 dark).
- **Fields:** label above (0.875rem, 600), input 48px tall, 1px strong-rule border, panel fill, no radius; the error sits under the input in Alert colour and the input border turns Alert. Placeholders use muted ink.
- **Secondary button:** 44px tall, 1px strong-rule border, panel fill, 0.875rem 600. For reversible actions (Desactivar, Reactivar).
- **Notice:** one line after an action, 1px border (Route Green for success, Alert for errors), weight 600, announced with role status or alert.
- **Tabs:** standard links in a row over a 1px strong rule; the current tab is a panel-filled box joined to the rule, the others are muted text. 44px tall.
- **Lists:** disc bullets with Route Red markers, 24px indent.
- **Selection:** yellow highlight with sign-black text. Text caret is Route Red.

## Do's and Don'ts

### Do:
- **Do** design and check every screen in both light and dark themes; light is mandatory, never a fallback.
- **Do** put a screen's subject on a placard: route code in Bungee, destination in condensed capitals, working content in the panel below.
- **Do** pick placard tone by route meaning: red section or public destination, green administration, blue only for what's next, blank for no route.
- **Do** keep enamel paints identical in both themes and flip only ground, panel, ink and rules.
- **Do** keep every tap target at least 44px tall and buttons at 48px.
- **Do** give the drop-in entrance to the first placard of a page only, inside the reduced-motion guard.
- **Do** write all UI copy in Spanish (Colombia).
- **Do** confirm an irreversible action in a modal placard of the route's own tone, with the irreversibility statement as the only bold block in a 1px Alert border and the safe choice focused first.
- **Do** lead a way back with the shared back link and its drawn arrow.
- **Do** widen a page to the 72rem column only when its subject is a wide table, and widen header, main and footer together so they share one left edge.
- **Do** reserve the same trailing marker slot in every grade cell of a table, so decimals align.

### Don't:
- **Don't** round corners or add shadows; separation is a 1px rule or a change of paint.
- **Don't** use Bungee for anything but placard route codes and the wordmark; a figure painted as a placard's route is a route code, the same figure in a panel or a table is Archivo.
- **Don't** use blue as a content signal for anything except "what's next for you" (the livery pinstripe is the only other blue).
- **Don't** put a kicker or eyebrow label above headings; the placard's destination line already sits under its route, inside the same heading.
- **Don't** separate a sticky column with a shadow; it draws its own 1px strong edge.
- **Don't** add soft gradients; the pinstripe's hard-stop bands are the only gradient.
- **Don't** fade content in or add motion beyond the one placard drop; state changes such as the route dimming are instant colour swaps.
- **Don't** use a typed arrow glyph for navigation; arrows are drawn SVG at 1.75 stroke.
- **Don't** bring Google's colours into anything other than the Google sign-in button.
