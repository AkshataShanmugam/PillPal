# Step 08 — Manual verification and test plan

## Context

`package.json` has no test runner configured (`pnpm@12.3.4`, Next 16 scripts
are just `dev`/`build`/`start`) — this plan does not introduce one (out of
scope per `Plan/00-overview.md` §6). Verification here is: a local dev run,
`curl`-based checks of the two new route handlers, and a manual browser
walkthrough mapped directly to `Prompt.txt`'s "Final Prototype Deliverable"
list, so there is a concrete, repeatable checklist rather than "it seemed to
work."

## Instructions

### 1. Environment check

```
pnpm install
```

Confirm `.env` (already present, gitignored) has `GROQ_API_KEY` set. Run:

```
pnpm dev
```

Watch the terminal for any startup errors from the new `app/api/voice/*`
routes (a syntax error there would show up as a Next.js build error on first
request, not at `pnpm dev` start, since Route Handlers compile lazily).

### 2. API route smoke tests (curl)

From the Bash tool (not PowerShell's `curl` alias):

```bash
# Expect 400 — no audio field
curl.exe -s -i -X POST http://localhost:3000/api/voice/transcribe

# Expect 400 — no transcript
curl.exe -s -i -X POST http://localhost:3000/api/voice/match -H "Content-Type: application/json" -d '{}'

# Expect 200, outcome "no_match" — empty medicines list short-circuits without calling Groq
curl.exe -s -X POST http://localhost:3000/api/voice/match -H "Content-Type: application/json" \
  -d '{"transcript":"my bp tablet is finished","language":"en","medicines":[]}'

# Expect 200, outcome "match" — crafted against the seed data in components/pillpal-types.ts
curl.exe -s -X POST http://localhost:3000/api/voice/match -H "Content-Type: application/json" \
  -d '{"transcript":"meri subah wali BP ki goli khatam ho gayi hai","language":"hi","medicines":[{"id":"ravi-amlo","name":"Amlodipine","cue":"Morning BP tablet","dose":"5 mg","schedule":"Morning after breakfast","nicknames":"BP tablet, pressure medicine"},{"id":"ravi-met","name":"Metformin","cue":"Diabetes tablet","dose":"500 mg","schedule":"Morning and evening with food","nicknames":"sugar tablet"}]}'
```

For the transcribe route's happy path, mic audio genuinely needs recording —
this is the one piece that's primarily tested in the browser (step 3 below),
not via curl, since generating a realistic multilingual voice sample from the
command line isn't representative of the real input.

### 3. Browser walkthrough — map to `Prompt.txt` "Final Prototype Deliverable"

Use the seed data in `components/pillpal-types.ts` (patient "Ravi Kumar",
3 medicines, 2 verified) via the demo profile picker in
`components/pillpal-entry.tsx`'s welcome screen.

- [ ] **Functional multilingual interface** — switch `patient.language` (via a
      caregiver editing the patient, or just check the seed values) across
      English/Hindi/Marathi/Tamil/Telugu and confirm the TTS read-back
      (`speechSynthesis`) actually speaks in a matching voice/locale where the
      OS has one installed; note where it falls back silently so the gap is
      documented, not hidden.
- [ ] **Sample patients, verified prescriptions and strip photographs** —
      already present in seed data; confirm at least one medicine shows a
      strip photo (upload one via the caregiver "Add medicine" form, since
      seed `photo` fields are empty strings).
- [ ] **Voice recognition and spoken responses** — record real speech in at
      least English + one Indian language, confirm a transcript appears and is
      spoken back correctly per step 05's `heard` state.
- [ ] **Medicine matching and YES/NO confirmation** — confirm YES leads to the
      refill-confirm prompt, NO returns to idle with the "no problem" notice,
      per step 05.
- [ ] **Refill creation and simulated caregiver/pharmacist notifications** —
      confirm a refill appears in "Request history" as "Pending confirmation,"
      and the simulated-notice lines render for each linked care-team member
      with no real message sent.
- [ ] **Pending Confirmation status and request history** — confirm a
      caregiver/pharmacist profile can see and "Confirm" the refill, advancing
      its status.
- [ ] **Error handling and retry functionality** — walk every case in step 06's
      checklist (noise, no-match, multiple-match, mic/network failure) live,
      not just in isolation.
- [ ] **Reload persistence** (added by step 01, not in the original spec list
      but now part of this build) — reload mid-session and confirm state
      survives, per step 01's acceptance criteria.

### 4. Production build check

```
pnpm build
```

Must succeed with no type errors (note: `next.config.mjs` currently sets
`typescript: { ignoreBuildErrors: true }` — don't rely on that to hide a real
mistake; read the build output even though it won't fail the build).

## Acceptance criteria

- [ ] All curl checks in §2 return the expected status/shape.
- [ ] All checklist items in §3 pass in an actual browser session (Chrome
      recommended for `MediaRecorder`/mic support parity with the dev
      environment).
- [ ] `pnpm build` completes without errors.
- [ ] Console (both browser and terminal/server) is free of unhandled
      exceptions during the full walkthrough.

## Common pitfalls

- `getUserMedia` requires either `https://` or `http://localhost` — testing
  via a LAN IP on a phone will silently fail; use `localhost` tunneling or
  deploy to a preview URL with HTTPS if device testing is needed.
- Groq rate limits on a free-tier key can make back-to-back curl tests during
  §2 return `429`s that look like failures — space requests out a few seconds
  if that happens, it's not a bug in the route.
