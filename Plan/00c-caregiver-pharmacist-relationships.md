# Step 00c — Caregiver/pharmacist relationship rules + simplified single-patient seed data

> **Update (post-implementation):** after this step and the rest of the plan
> were implemented, the user asked to remove the pharmacist role from the app
> entirely "for now." `PillPalRole` is now `'patient' | 'caregiver'` only — no
> pharmacist profile, no pharmacist UI, no pharmacist-specific cardinality
> branch (a caregiver is still capped at one patient; that's the only rule
> left). This doc is kept as-is below for historical context on the original
> three-role design, in case pharmacist support is reintroduced later — it is
> no longer an accurate description of the live code.

## Context

Explicit decisions from the user, verbatim requirements to implement:

1. "The caregiver need not have other caregiver information. Only patient
   needs caregiver info." → only the **patient role view** shows the "Care
   circle" (list of linked caregivers/pharmacists); caregiver and pharmacist
   views must not display other care-team members' info.
2. "Multiple caregivers can be mapped to one patient and one caregiver can be
   mapped to one patient." → one **patient** ↔ many **caregivers** is allowed,
   but each **caregiver** profile may be linked to **at most one patient**.
3. "One pharmacist can be mapped to multiple patients." → pharmacist ↔ patient
   stays many-to-many, unrestricted on the pharmacist side (already the
   current behavior — no change needed there).
4. "For now let's keep things simple. One patient is there in demo." → reduce
   seed data to a single patient (today's seed has three: Ravi, Sarita,
   Mohan, where the latter two have no medicines at all).

Today's model (`components/pillpal-types.ts:30-33`,
`components/pillpal-app.tsx:20-24`): `PillPalPatientLink = { profileId,
patientId }` is fully many-to-many with **no cardinality restriction on
either side**, and the current seed data actually *violates* the new rule
already — `caregiver-meera` is linked to both `patient-ravi` and
`patient-sarita` in `initialPatientLinks` (`pillpal-types.ts:64-70`).

## Instructions

### 1. Enforce "one caregiver → at most one patient" (`components/pillpal-app.tsx`)

Add one reusable validation function near the other helpers at the top of the
file (next to `canAccessPatient`), used by every code path that creates a
link — don't duplicate this check in two places:

```ts
function caregiverPatientLimitError(profile: PillPalProfile, patientId: string, links: PillPalPatientLink[]): string | null {
  if (profile.role !== 'caregiver') return null
  const existingLink = links.find((link) => link.profileId === profile.id && link.patientId !== patientId)
  if (!existingLink) return null
  return 'This caregiver is already linked to a different patient. A caregiver can only be linked to one patient in this demo.'
}
```

Call this inside both places a link gets created:
- `addPatient` (`pillpal-app.tsx:86-109`) — when `activeProfile.role ===
  'caregiver'` and they're about to be linked to a *new or existing* patient
  (both the "existing patient, not yet linked" branch and the "brand new
  patient" branch create a link to `activeProfile.id` — check before either).
  Pharmacists are unaffected (skip the check, matches rule 3).
- `shareCaregiver` (`pillpal-app.tsx:111-121`) — checks the *recipient*
  (`recipient`, not `activeProfile`) before creating their link, since that's
  whose cardinality is being affected.

Log a warning with `logger.warn('app.<fn>', ...)` whenever this check blocks
an action (ties into the logging work in step 07 — add it now since you're
already touching these functions, don't leave it for step 07 to re-visit).

### 2. Hide the care-team roster from non-patient roles (`components/pillpal-workspace.tsx`)

The "Care circle" card (`pp-circle-card`, around lines 210-214) currently
renders unconditionally for every role. Gate its rendering on `isPatient`:

```tsx
{isPatient && <section className="pp-card pp-circle-card" ...>
  {/* unchanged contents */}
</section>}
```

Caregiver/pharmacist roles keep every other card (medicines, refill history)
— only the roster of *other people* is hidden from them. The "Share patient"
action (inviting another caregiver/pharmacist) is a caregiver/pharmacist
action today triggered from inside that same card — since the card is now
patient-only, **move the "share care team member" control out of
`pp-circle-card`** into a place caregiver/pharmacist can still reach it (e.g.
a small action near the patient heading, visible only when `canManage`),
since sharing is still something they need to do even though they can't see
the resulting roster. Keep the actual `onShareCaregiver` logic unchanged —
this is a UI relocation only.

### 3. Rewrite seed data to a single patient (`components/pillpal-types.ts`)

Coordinate this with `00b-medicine-catalog.md`'s type changes — do both
rewrites of this file in one pass. Resulting seed shape:

```ts
export const initialProfiles: PillPalProfile[] = [
  { id: 'patient-ravi-profile', name: 'Ravi Kumar', phone: '+919876500001', role: 'patient' },
  { id: 'caregiver-meera', name: 'Meera Shah', phone: '+919876500002', role: 'caregiver' },
  { id: 'caregiver-ajay', name: 'Ajay Shah', phone: '+919876500003', role: 'caregiver' },
  { id: 'pharmacist-leena', name: 'Leena Patel', phone: '+919876500004', role: 'pharmacist' },
]

export const initialCatalog: MedicineCatalogEntry[] = [
  { id: 'catalog-amlodipine-5mg', name: 'Amlodipine', dose: '5 mg', photo: '/placeholder.jpg' },
  { id: 'catalog-metformin-500mg', name: 'Metformin', dose: '500 mg', photo: '/placeholder.jpg' },
  { id: 'catalog-thyroxine-25mcg', name: 'Thyroxine', dose: '25 mcg', photo: '/placeholder.jpg' },
]

export const initialPatients: PillPalPatient[] = [
  {
    id: 'patient-ravi', name: 'Ravi Kumar', phone: '+919876500001', language: 'Hindi', patientProfileId: 'patient-ravi-profile',
    medicines: [
      { id: 'ravi-amlo', catalogId: 'catalog-amlodipine-5mg', cue: 'Morning BP tablet', schedule: 'Morning · after breakfast', nicknames: 'BP tablet, pressure medicine', verifiedBy: 'Leena Patel' },
      { id: 'ravi-met', catalogId: 'catalog-metformin-500mg', cue: 'Diabetes tablet', schedule: 'Morning & evening · with food', nicknames: 'sugar tablet', verifiedBy: 'Leena Patel' },
      { id: 'ravi-thy', catalogId: 'catalog-thyroxine-25mcg', cue: 'Thyroid tablet', schedule: 'Morning · before breakfast', nicknames: 'thyroid medicine', verifiedBy: '' },
    ],
  },
]

export const initialPatientLinks: PillPalPatientLink[] = [
  { profileId: 'caregiver-meera', patientId: 'patient-ravi' },
  { profileId: 'caregiver-ajay', patientId: 'patient-ravi' },
  { profileId: 'pharmacist-leena', patientId: 'patient-ravi' },
]
```

Notes on this seed data:
- `patient-sarita` and `patient-mohan` are removed entirely, per "one patient
  in demo."
- Phone numbers are filled in for every profile/patient (today they're all
  `''`, which means the "sign in with phone" flow in `pillpal-entry.tsx` can
  never find a match from seed data alone — this was a pre-existing gap, fixed
  here since you're already rewriting this file). Use obviously-fake demo
  numbers like above, not real numbers.
- The two caregivers (Meera, Ajay) are each linked to exactly one patient
  (Ravi) — satisfies rule 2 both ways (patient has multiple caregivers; each
  caregiver has only one patient). The pharmacist (Leena) is linked to one
  patient here only because there's only one patient to demo against — the
  *rule* (pharmacist can have many) is enforced in code (step 1 above doesn't
  restrict pharmacists), not by the seed data shape.
- Photos use `/placeholder.jpg` (already in `public/`) as a stand-in for a
  real strip photo — swap for something more medicine-shaped later if
  desired, out of scope for this step.

## Acceptance criteria

- [ ] Signing in as caregiver Meera (`+919876500002`) or Ajay
      (`+919876500003`) via the phone sign-in flow in `pillpal-entry.tsx`
      works against seed data with no manual setup.
- [ ] Attempting to link a second caregiver profile to a patient who already
      has that same caregiver linked elsewhere is blocked with the message
      from `caregiverPatientLimitError`, both via `addPatient`'s
      confirm-existing-patient path and via `shareCaregiver`.
- [ ] A pharmacist can still be linked to more than one patient with no error
      (construct a second patient manually via the caregiver "Add patient"
      form during testing, even though seed data itself has only one).
- [ ] Signed in as the patient (Ravi), the "Care circle" card is visible and
      lists Meera, Ajay, and Leena.
- [ ] Signed in as a caregiver or pharmacist, the "Care circle" roster card is
      **not** rendered, but the "share a care-team member" action is still
      reachable and still works.
- [ ] `pnpm build` succeeds (confirms the type changes from 00b are correctly
      threaded through everywhere `PillPalPatientLink`/`initialPatients` are
      used).

## Common pitfalls

- Don't forget `choosePatientFor` (`pillpal-app.tsx:40-42`) and
  `canAccessPatient` (`pillpal-app.tsx:20-24`) are unaffected by the
  cardinality rule — they answer "which patients can this profile see," not
  "how many links can this profile have." Don't conflate the two.
- The cardinality check belongs in `pillpal-app.tsx` (the state owner), not in
  `pillpal-workspace.tsx` — the workspace component should only ever surface
  the error string a handler returns, as it already does for other
  validation errors.
- When moving the "share care-team member" control out of the now patient-only
  circle card, keep it gated on `canManage` (caregiver/pharmacist) exactly as
  it is today — don't accidentally expose it to the patient role too.
