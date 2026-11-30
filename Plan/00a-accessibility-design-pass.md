# Step 00a — Accessibility-focused design pass

## Context

Scope, per explicit decision: **accessibility fixes only** — keep the current
layout, colors, and overall look; fix what conflicts with `Prompt.txt` §4's
explicit requirement for the primary persona (elderly, often low-vision,
limited dexterity): *"Large buttons, readable text and high contrast."* This is
not a subjective restyle — every change below is tied to a concrete,
measured problem in the current `app/globals.css`.

## Findings

### 1. Text is too small almost everywhere

A tally of every `font-size` declaration in `app/globals.css`:

| px | count |
|---|---|
| 8 | 5 |
| 9 | 26 |
| 10 | 38 |
| 11 | 27 |
| 12 | 6 |
| 13 | 8 |

**91 of 130 declarations (70%) are 8-11px.** This includes body-level copy a
patient needs to actually read during the voice flow: `.pp-voice-panel p`
(10px), `.pp-match-card small` (9px, carries the medicine dose detail),
`.pp-workspace-notice` (10px, carries every error/status message in the voice
flow), `.pp-call-family span` (9px).

### 2. Several muted-text colors fail WCAG AA contrast

Worked example using the standard relative-luminance contrast formula:
`.pp-voice-copy p` / `.pp-eyebrow`-adjacent text color `#7a877d` on white
`#fff` background → **contrast ratio ≈ 3.76:1**. WCAG AA requires 4.5:1 for
normal text (3:1 only applies to large/bold text ≥18.66px bold or ≥24px) — this
color fails AA at the actual font sizes it's used at (9-11px).

Same method needs applying to the other muted-text tokens currently in use —
`#819087`, `#748278`, `#74867a`, `#806748` — against each background they
actually sit on (`#fff`, `#f6f8f3`, `#f1f7ef`, `#f6f3e9`).

### 3. Touch targets are inconsistent

`.pp-voice-button` is already a generous 60px circle — good. But the
confirmation buttons that matter most (`.pp-match-card button`, including the
YES button that confirms a medicine identification) are `min-height: 40px`,
and `.pp-call-family a/button` are also `min-height: 40px`. 40px is below the
commonly-cited 44-48px minimum comfortable touch target for users with limited
dexterity (spec explicitly calls out "limited dexterity").

## Instructions

1. Introduce a small, reusable type-scale as CSS custom properties at the top
   of `app/globals.css` (don't hand-edit 130 scattered literals — define the
   scale once, then swap declarations to reference it):
   ```css
   :root {
     --fs-caption: 13px;   /* was mostly 9-11px */
     --fs-body: 15px;      /* was mostly 10-12px */
     --fs-label: 14px;     /* small UI labels/eyebrows that were 9-10px */
   }
   ```
   Do not introduce a full design-token system beyond this — three tiers is
   enough to fix the actual problem found above; headings (already 18-27px)
   are untouched.
2. Replace every `font-size` declaration currently below 13px with the
   appropriate variable above. Leave 12-13px+ declarations as-is unless a
   specific one is flagged in your own pass as still too small for its
   context (e.g. a label sitting right next to a 9px one that's being fixed).
3. Audit every muted-text color against its actual background using the
   contrast formula demonstrated above (or any WCAG contrast calculator) and
   darken any pair under 4.5:1 just enough to clear it — keep the same hue so
   the palette still reads as intentional, not a different theme.
4. Raise `min-height` on `.pp-match-card button` (including `.pp-yes-button`)
   and `.pp-call-family a/button/.pp-call-patient` from `40px` to `48px`.
   Check no other interactive element in `app/globals.css` is below 44px and
   fix those too (e.g. `pp-verify-button`, `pp-icon-action` if present).
5. Re-check nothing regresses at the existing `max-width: 680px` mobile
   breakpoint (there are several breakpoint-specific overrides already in the
   file that also set small font sizes/paddings — they need the same fix, not
   just the base rules).

## Acceptance criteria

- [ ] No text used for voice-flow status/error/medicine-detail copy renders
      below 13px at any breakpoint.
- [ ] Every muted-text/background pairing actually used in the app computes to
      ≥4.5:1 contrast (spot-check with the formula or a calculator, don't just
      eyeball it).
- [ ] Every clickable button/link in the voice confirmation flow and call-family
      actions has `min-height` ≥48px.
- [ ] Visual regression check: open the app before/after and confirm layout
      doesn't break (text wrapping, card overflow) now that text is larger —
      some flex/grid gaps or fixed-width containers sized around the old
      smaller text may need minor adjustment.

## Common pitfalls

- Don't touch color *hues* or the overall layout/spacing system — this is a
  targeted accessibility fix, not a redesign (that's explicitly out of scope
  per the decision made for this step).
- Increasing font sizes can overflow fixed-width flex children (e.g.
  `.pp-match-card small`/`strong` inside a `flex: 1 1 100%` row) — check
  wrapping after the change, don't just bump the number and move on.
