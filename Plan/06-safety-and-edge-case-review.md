# Step 06 — Safety and edge-case review (QA pass, not new implementation)

## Context

PillPal is a medication-adjacent demo, and both `Prompt.txt` §4 and
`Impact.txt`'s "main risk" paragraph are explicit and strict about what the
system must *never* do. This step is a deliberate pause to re-read the
finished implementation from steps 01-05 against the spec clause-by-clause,
before calling the feature "done." Do not write new features here — only fix
violations found. If something is already compliant, check it off; if not, go
fix it in the relevant file and note what changed.

## Checklist — walk the running app against each clause

Safety constraints (`Prompt.txt` §4, `Impact.txt`):
- [ ] The match API (`app/api/voice/match/route.ts`) can only ever return ids
      present in the request's `medicines` array — re-confirm the
      `validIds`/`.filter()` guards from step 04 are intact and were not
      weakened.
- [ ] No code path auto-selects a medicine when the model says `multiple` —
      confirm in `pillpal-workspace.tsx` that `heard-multiple` always requires
      a tap before transitioning to `heard`.
- [ ] No code path transitions straight to `confirmed`/refill without the
      patient tapping YES on a `heard` card — search for every place
      `createRefill`/`onCreateRefill` is called and confirm it's unreachable
      except via the YES button.
- [ ] `createRefill` in `components/pillpal-app.tsx:143-149` still requires
      `medicine.verifiedBy` truthy — confirm step 05 didn't bypass this by
      constructing a different medicine object than the one in `patient.medicines`.
- [ ] Refill status always starts as `'Pending confirmation'` and only a
      caregiver/pharmacist (`onUpdateRefill`, restricted at
      `pillpal-app.tsx:151-156`) can advance it — unchanged by this plan, just
      confirm nothing in steps 01-05 touched this gate.
- [ ] No automatic SMS/call/payment is actually sent anywhere — the "simulated
      notice" UI copy (`pillpal-workspace.tsx` refill-history section) must
      still read as simulated, not imply a real message was sent.
- [ ] Nothing in the new LLM system prompt (step 04) or UI copy (step 05) ever
      asks the model to suggest a substitute medicine, change a dosage, or
      advise on treatment — re-read `SYSTEM_PROMPT` in
      `app/api/voice/match/route.ts` once more for scope creep.

Difficult-situation handling (`Prompt.txt` §3), one check per bullet, each
reproduced live in the browser:
- [ ] **Background noise** — record mostly silence/background hiss → see the
      `no-speech` state's "repeat slowly or move somewhere quieter" message,
      not a wrong match.
- [ ] **Different accents** — not independently testable without real speech
      samples in multiple accents; confirm instead that nothing in the system
      prompt or transcription call *assumes* a particular accent (e.g. no
      language hint is passed to Whisper, per the step 03 decision) — this is
      a design check, not a live test.
- [ ] **Mixed languages** — say a transcript that code-switches (e.g. "Meri
      subah wali BP tablet khatam ho gayi") and confirm the match API still
      resolves it correctly (it only sees text, so this is really a Whisper +
      `openai/gpt-oss-120b` quality check — do this live with the mic, not
      just a crafted request body, since real accented/mixed audio is the
      actual risk surface).
- [ ] **Misheard names** — confirm the raw transcript is always shown
      (`heard`/`heard-multiple`/`no-match` states all carry `transcript`)
      before any confirmation is possible.
- [ ] **Multiple matches** — covered above; also confirm the photo displays
      per-candidate when available so a patient can visually distinguish two
      similarly-named medicines.
- [ ] **No match** — covered above.
- [ ] **Connectivity or microphone failure** — turn off network (devtools
      offline mode) mid-recording and confirm the `error` state appears with a
      retry-or-caregiver message, and that the patient's existing verified
      medicine list is untouched (no state was mutated by the failed call).

## Acceptance criteria

- [ ] Every box above is checked, or has a one-line note on what was fixed and
      in which file.
- [ ] No regressions to the pre-existing access-control rules in
      `components/pillpal-app.tsx` (`canAccessPatient`, role checks on every
      mutator) — these were out of scope for steps 01-05 and must be untouched.

## Common pitfalls

- Resist the urge to "improve" the system prompt's wording further here unless
  a specific test case above actually fails — this step is verification, not
  iteration for its own sake.
- If a live mixed-language test genuinely fails (wrong match, not just a UI
  gap), the fix belongs in the `SYSTEM_PROMPT` (step 04's file) or possibly
  swapping back to a language hint strategy — treat that as a real finding to
  fix here, not something to defer silently.
