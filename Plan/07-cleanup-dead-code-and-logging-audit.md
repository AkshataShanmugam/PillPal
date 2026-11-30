# Step 07 — Dead code removal + logging audit on existing CRUD code

## Context

The user asked for clean, lean code with no unused/duplicated functions, and
for logs to be added "in functions that previously did not have logs." Steps
02-05 add logging to all *new* code. This step closes the gap on the
*existing* handler functions in `components/pillpal-app.tsx` and the form
submit handlers in `components/pillpal-workspace.tsx`, none of which currently
log anything, and removes the one confirmed-dead file.

## Instructions

### 1. Delete dead code

- Delete `components/pillpal-role-select.tsx`. Confirmed unused: a repo-wide
  grep for `pillpal-role-select` and `PillPalRoleSelect` only matches the file
  itself (its own import/export), and the app's actual role-selection UI lives
  in `components/pillpal-entry.tsx`'s `'welcome'` mode instead.

### 2. Add logging to `components/pillpal-app.tsx`

Using the shared `logger` from step 02 (`import { logger } from '@/lib/logger'`),
add one log line at the meaningful outcome of each handler — success and
rejection paths both, since the rejection paths are exactly the demo-security
decisions worth being able to trace:

- `signIn(phone)` — log the normalized-phone lookup result: found vs. not
  found (never log the raw phone number itself in the "not found" case beyond
  what's already visible in the UI — fine to log the normalized form here
  since this is a client-side demo, not a real auth system).
- `register(profile)` — log validation failures (missing name, invalid phone,
  duplicate phone) and successful registration (profile id + role).
- `addPatient(patient, confirmPatientId)` — log each branch: linked-existing,
  confirm-existing-prompted, created-new, error — this function already has
  four distinct `return` shapes, so the log should match which one was taken.
- `shareCaregiver(patientId, phone)` — log success/failure reasons (recipient
  not found, already linked, patient not in scope).
- `addMedicine` / `updateMedicine` / `verifyMedicine` — log the patient id +
  medicine id + (for `updateMedicine`) that verification was reset, since this
  is a safety-relevant side effect worth being able to audit.
- `createRefill` — log patient id + medicine id when a refill is created, and
  log (as a warning) the no-op case where an unverified/missing medicine was
  attempted — this is the exact path `Impact.txt` is most worried about, so
  it's worth being able to see in logs that the guard fired.
- `updateRefill` — log refill id + old/new status.

Keep every log line to the `logger.info`/`logger.warn` pattern already
established in steps 02-05 (`logger.<level>('app.<functionName>', 'message',
{ ...context })`), e.g.:

```ts
function createRefill(patientId: string, medicine: PillPalMedicine) {
  if (!activeProfile || activeProfile.role !== 'patient') return
  const patient = visiblePatients.find((item) => item.id === patientId)
  const verifiedMedicine = patient?.medicines.find((item) => item.id === medicine.id && item.verifiedBy)
  if (!patient || !verifiedMedicine) {
    logger.warn('app.createRefill', 'Refused: medicine not found or not verified', { patientId, medicineId: medicine.id })
    return
  }
  logger.info('app.createRefill', 'Refill created', { patientId, medicineId: verifiedMedicine.id })
  setRefills((current) => [{ id: `refill-${Date.now()}`, patientId: patient.id, medicineId: verifiedMedicine.id, medicineName: verifiedMedicine.name, createdAt: new Date().toISOString(), status: 'Pending confirmation' }, ...current])
}
```

### 3. Add logging to form submit handlers in `components/pillpal-workspace.tsx`

`submitPatient`, `saveMedicine` already call into the (now-logged)
`pillpal-app.tsx` handlers, so avoid double-logging the same event from both
layers — only add a log here if the workspace layer makes its own decision the
app layer can't see (e.g. `savePatient`'s client-side validation messages
before `onAddPatient` is even called). Use scope `'workspace.<handler>'` to
keep it distinguishable from `'app.<handler>'` in the console.

### 4. Don't over-log

- Do not add a log line to every render or every `setNotice` call — only at
  meaningful state transitions / decisions, matching the density already
  established in steps 02-05's new code.
- Do not introduce a logging *library* (pino, winston, etc.) — `lib/logger.ts`
  from step 02 is intentionally the only logging mechanism in this codebase.

## Acceptance criteria

- [ ] `components/pillpal-role-select.tsx` no longer exists, and `pnpm build`
      still succeeds (confirming nothing else referenced it).
- [ ] Every exported handler function in `pillpal-app.tsx` that has more than
      one outcome branch now logs which branch it took.
- [ ] `grep -rn "console\." components app lib` finds **no** raw
      `console.log`/`console.warn`/`console.error` calls outside
      `lib/logger.ts` itself — everything goes through `logger`.
- [ ] No duplicate log lines for the same user action (check the console while
      performing one action, e.g. adding a patient, and confirm you see one
      coherent log line, not two near-identical ones from both layers).

## Common pitfalls

- Don't log the full `profiles`/`patients` arrays (noisy, and would include
  phone numbers in bulk) — log ids and the specific fields relevant to the
  decision being traced.
- This step touches many small call sites — do it as one pass reading top to
  bottom through `pillpal-app.tsx`, rather than hunting function-by-function,
  so none are missed.
