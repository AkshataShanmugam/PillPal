# PillPal — Implementation Plan Overview

## 1. Problem statement (from `OriginalDocs/`)

PillPal is a voice-first medicine identification and refill assistant for elderly
Indian patients (chronic conditions: BP, diabetes, thyroid) who struggle to read
tiny strip print, remember exact drug names/strengths, or type into search bars.
Full spec lives in `OriginalDocs/Prompt.txt` — that file is the acceptance spec
for the voice flow and must be re-read before each step below, since every step
references specific clauses in it.

Non-negotiable safety constraints (from `Prompt.txt` §4 and `Impact.txt`):
- Only match against the **patient's caregiver-verified** medicine list. Never
  consult an external drug database, never invent a dosage, never recommend or
  substitute a medicine.
- Explicit patient confirmation (YES/NO) is mandatory before anything is treated
  as identified.
- Refill requests are always "Pending confirmation" until a caregiver/pharmacist
  acts — never auto-send, never auto-order.
- When uncertain (no match, multiple plausible matches, noise, misheard input),
  the system must say so and ask the patient to retry or contact their care
  team — it must never guess.

## 2. Audit of the existing codebase

The app is a Next.js 16 / React 19 / Tailwind 4 client-only prototype (all state
lives in `useState` inside `components/pillpal-app.tsx`, no backend, no
database). Key files:

| File | Role |
|---|---|
| `components/pillpal-types.ts` | Shared types + demo seed data (profiles, patients, medicines, links) |
| `components/pillpal-app.tsx` | Top-level state container: auth-by-phone (demo only), patient/medicine/refill CRUD, access control |
| `components/pillpal-entry.tsx` | Sign-in / register / pick-a-demo-profile screen |
| `components/pillpal-workspace.tsx` | Main screen: care list, voice panel, medicine list, care circle, refill history |
| `components/pillpal-role-select.tsx` | **Dead code** — not imported anywhere (confirmed via repo-wide grep), superseded by `pillpal-entry.tsx`'s role picker |
| `app/globals.css` | All styling, flat `.pp-*` class convention (no CSS modules, no Tailwind component classes used for app UI) |
| `.env` | Contains `GROQ_API_KEY` (already gitignored via `.env*`) — currently unused anywhere in the codebase |

**What already works:** role-based access (patient sees only their own record,
caregivers/pharmacists see linked patients), medicine CRUD with a "Verified by"
gate, refill request creation restricted to patients confirming a *verified*
medicine, refill status updates restricted to caregiver/pharmacist, call-family
links, demo profile switching.

**What's missing / broken relative to `Prompt.txt`:**

1. **No AI is wired up at all.** `GROQ_API_KEY` sits unused. Voice recognition
   uses the raw browser `webkitSpeechRecognition` API directly in
   `pillpal-workspace.tsx` (`startVoice()`), which is not guaranteed to exist in
   most browsers, and the spec explicitly asks for a live multilingual speech
   service.
2. **Matching is a naive substring check**
   (`pillpal-workspace.tsx:70-89`, `matchMedicine()`): it lowercases the
   transcript and checks if it *contains* a comma-split term from
   `name`/`cue`/`nicknames`. This cannot handle accents, code-switching,
   paraphrasing, or word-order differences, and it silently takes the *first*
   array match — it can never report "multiple matches" even though two
   medicines could share a cue like "morning tablet" (the exact scenario
   `Impact.txt` calls out as the main risk).
3. **No interpreted-text confirmation step.** Spec step 3/"Misheard names"
   requires showing the transcribed text before confirmation; the current flow
   jumps straight from mic tap to a TTS read-back of the *matched medicine*,
   never showing what the patient was heard saying.
4. **No "multiple matches" UI.** Required by spec §3.
5. **No distinct handling for background noise / empty transcript** vs. "no
   match" vs. "mic/connectivity failure" — today `recognition.onerror` and "no
   match" show nearly the same generic notice.
6. **State does not survive a reload** — acceptable for a hackathon demo, but
   the user has asked to add localStorage persistence (see step 01), so the
   "Demo only: profiles and changes reset when this page is reloaded" copy in
   `pillpal-entry.tsx` also needs correcting once that lands.
7. **No logging anywhere.** None of the handler functions in `pillpal-app.tsx`
   or `pillpal-workspace.tsx` log anything, which will make debugging the new
   voice/API flow hard.
8. Dead file `components/pillpal-role-select.tsx`.

## 3. Decisions made with the user (2026-11-30)

- STT model: **`whisper-large-v3-turbo`** via Groq's OpenAI-compatible
  `/audio/transcriptions` endpoint (fast + strong multilingual accuracy).
- Matching model: **`openai/gpt-oss-120b`** via Groq's
  `/chat/completions` endpoint with JSON mode — this is the safety-critical
  step (deciding match / no-match / ambiguous), so reasoning quality wins over
  latency/cost. (Originally planned as `llama-3.3-70b-versatile`; that model
  had been removed from Groq's catalog by the time step 04 was implemented —
  confirmed via this account's live `/models` list — so `openai/gpt-oss-120b`,
  the largest general-purpose chat model this key has access to, was swapped
  in and verified against all three match outcomes with real requests.)
- TTS stays as the browser's `speechSynthesis` API (already locale-aware via
  the existing `speechLocales` map) — this counts as a "live" multilingual TTS
  service per the spec, and Groq does not offer first-class Indic-language TTS
  today. No change needed there beyond what step 05 touches for read-back
  ordering.
- Persistence: **add localStorage persistence** (new step 01) so demo data
  survives a reload — explicitly requested, scoped as a single JSON blob under
  one versioned key, hydrated post-mount to avoid SSR/hydration mismatches.
- No new npm dependencies: call Groq's REST endpoints directly with `fetch`
  (it's OpenAI-API-compatible) instead of adding the `groq-sdk` or `openai`
  packages — keeps the dependency list lean for two call sites.

## 4. Architecture decisions

- **`GROQ_API_KEY` is server-only.** It must never reach client bundles. All
  Groq calls happen in Next.js Route Handlers under `app/api/voice/*`; the
  client only ever talks to our own `/api/voice/...` endpoints.
- **One shared Groq client module** (`lib/groq.ts`) wraps both the
  transcription call and the JSON chat-completion call, so the two route
  handlers don't duplicate fetch/error-handling/logging code.
- **One shared logger module** (`lib/logger.ts`), used by both the new server
  code and the existing client handler functions that currently have zero
  logging.
- **One shared storage module** (`lib/storage.ts`) for the new localStorage
  persistence, generic enough to not special-case PillPal's shape.
- Reuse the existing `.pp-*` CSS naming convention and existing nearby classes
  (`.pp-match-card`, `.pp-workspace-notice`) for new UI states rather than
  introducing a new styling system.

## 5. Step order

Each step is its own file in `Plan/`, self-contained with instructions,
acceptance criteria, and common pitfalls. Execute in this order (each builds on
the previous):

0. `00a-accessibility-design-pass.md` — fix the concrete accessibility gaps
   against `Prompt.txt` §4 (small text, low-contrast colors, undersized touch
   targets). Design only, no data/behavior change.
0. `00b-medicine-catalog.md` — introduce a central medicine catalog
   (`MedicineCatalogEntry`) that patient records reference by id instead of
   duplicating name/dose/photo per patient.
0. `00c-caregiver-pharmacist-relationships.md` — enforce "one caregiver → at
   most one patient" / "one pharmacist → many patients," hide the care-team
   roster from non-patient roles, and simplify seed data to a single patient.
   (Coordinate 00b and 00c together — both rewrite `pillpal-types.ts`'s seed
   data in the same pass.)
1. `01-persistence-layer.md` — localStorage persistence (now also covers the
   new `catalog` state from 00b — see that step's note)
2. `02-groq-client-and-logging.md` — `lib/groq.ts` + `lib/logger.ts` shared infrastructure
3. `03-speech-to-text-api.md` — `POST /api/voice/transcribe`
4. `04-medicine-matching-api.md` — `POST /api/voice/match`
5. `05-voice-flow-ui-integration.md` — rewire `pillpal-workspace.tsx` to record audio and call the two new routes, covering every state in `Prompt.txt` §3 (medicines sent to the match API must be resolved through `lib/medicine.ts`'s `resolveMedicine`, per 00b)
6. `06-safety-and-edge-case-review.md` — QA pass against every safety/edge-case clause in `Prompt.txt` and `Impact.txt`
7. `07-cleanup-dead-code-and-logging-audit.md` — delete dead file, add logging to the existing CRUD functions that still lack it
8. `08-manual-verification-and-test-plan.md` — how to actually run and check all of the above
9. `09-docker-deployment.md` — Dockerfile + docker-compose.yml satisfying the
   hackathon's `OriginalDocs/BuildRequirements.md` checklist (public repo
   aside, which is out of code scope)

Steps 00a/00b/00c were added after the user reviewed this plan and asked for
an accessibility pass and a data-model rework before any backend work starts
— see those files for the exact decisions (central medicine catalog,
caregiver/pharmacist cardinality rules, single-patient seed data).

**Post-implementation update:** after all steps above landed, the pharmacist
role was removed from the app entirely (user request, "for now"). `PillPalRole`
is `'patient' | 'caregiver'` only — see the note at the top of
`00c-caregiver-pharmacist-relationships.md` for what changed.

## 6. Explicitly out of scope (flag if this assumption is wrong)

- No real SMS/call integration (spec asks for *simulated* notices only — this
  already exists and is not being changed).
- No backend database / multi-device sync — localStorage is per-browser, which
  matches "prototype, no real pharmacy integration."
- No authentication hardening (phone-number "login" stays a demo convenience,
  as already disclaimed in the UI).
- No automated test framework is being introduced (no test runner currently in
  `package.json`); verification is manual (step 08) plus `curl`-based checks of
  the two API routes.
