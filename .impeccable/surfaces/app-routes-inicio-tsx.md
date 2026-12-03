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

THESIS: Each section is a bus route; its painted placard says where you are going and how far you are from 3.0. Refuses the LMS default of white cards with a blue progress bar.

OWN-WORLD: Enamel bus livery. Yellow #F5C518 header band with a blue-over-green double pinstripe; red #D62718 placards with white Bungee route lettering; ink #151515 on white (light) or white on graphite #17181A (dark), placards keep their enamel colours in both. One reserved blue #1D4FA6 marks only "what's next for you". Green #177A3F is the admin route's placard; the blank placard is an unlit sign, black #151515 with yellow lettering, in both themes. Archivo for everything else. 1px rules, no shadows, no radius.

STORY: The visitor recognises the bus-route placard, reads the route (section code) and destination (subject), finds their current grade and the next stop, and taps in. Signing in is one obvious button with the consent line under it.

FIRST VIEWPORT: Yellow header band with the painted wordmark left and the person's name plus "Salir" right, pinstripe under it. On /inicio: a heading "Tus grupos" with the term beside it (no kicker), then either section placards stacked full width, or the empty state set as a blank destination placard ("SIN RUTA") with the explanation and the signed-in email. Admin sees an "Administración" placard first. On /entrar: a single destination placard "ENTRAR" with the Google button inside the white panel below it, consent line under the button.

FORM: Letrero de buseta (assigned, candidate 5 of 7). seed:2b11404bb163e690. Raises kept: Publicar isolated by space; one reserved colour for next; straight route line with fixed-size stops; focused item expands while the rest dims; 1px rules, no shadows.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
