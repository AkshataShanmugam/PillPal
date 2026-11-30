# Step 00b — Centralized medicine catalog

## Context

Per the user's explicit decision: *"there should be a directory which
maintains list of all medicines, the images, etc. And then the others should
source from there."* Today, `PillPalMedicine` (`components/pillpal-types.ts:10-19`)
embeds the medicine's identity (`name`, `dose`, `photo`) directly inside each
patient's `medicines` array — every patient duplicates the full record even
when it's the same drug, and there is no single place that "owns" a medicine's
canonical name/strength/photo.

This step introduces a shared medicine catalog that patient records reference
by id, instead of duplicating. **Keep it simple** (explicit instruction): no
separate catalog-management screen, no editing of existing catalog entries —
a new catalog entry is only ever created (never mutated) when a caregiver/
pharmacist adds a medicine that doesn't already exist in the catalog by
name+dose, and reused when it does.

## Data model changes — `components/pillpal-types.ts`

Replace the current flat `PillPalMedicine` with a split model:

```ts
export type MedicineCatalogEntry = {
  id: string
  name: string
  dose: string
  photo: string
}

export type PillPalMedicine = {
  id: string
  catalogId: string   // -> MedicineCatalogEntry.id
  cue: string          // patient-specific spoken nickname, e.g. "Morning BP tablet"
  schedule: string      // patient-specific timing
  nicknames: string     // patient-specific comma-separated alternate names
  verifiedBy: string
}
```

`PillPalPatient.medicines: PillPalMedicine[]` keeps the same field name and
shape otherwise. Seed data (`initialCatalog`, `initialPatients`) needs
rewriting to match — coordinate with `00c-caregiver-pharmacist-relationships.md`,
which also rewrites the seed data in the same file; do these two steps'
seed-data edits together in one pass over `pillpal-types.ts` to avoid
conflicting rewrites.

## New shared module — `lib/medicine.ts`

One reusable resolver + one reusable catalog dedup helper, used everywhere a
component currently reads `medicine.name`/`medicine.dose`/`medicine.photo`
directly, and everywhere a medicine is added:

```ts
import type { MedicineCatalogEntry, PillPalMedicine } from '@/components/pillpal-types'
import { logger } from '@/lib/logger'

export type ResolvedMedicine = PillPalMedicine & { name: string; dose: string; photo: string }

export function resolveMedicine(medicine: PillPalMedicine, catalog: MedicineCatalogEntry[]): ResolvedMedicine {
  const entry = catalog.find((item) => item.id === medicine.catalogId)
  if (!entry) logger.warn('medicine.resolve', 'Catalog entry missing for medicine', { medicineId: medicine.id, catalogId: medicine.catalogId })
  return { ...medicine, name: entry?.name ?? 'Unknown medicine', dose: entry?.dose ?? '', photo: entry?.photo ?? '' }
}

export function findOrCreateCatalogEntry(catalog: MedicineCatalogEntry[], name: string, dose: string, photo: string): { catalog: MedicineCatalogEntry[]; entry: MedicineCatalogEntry } {
  const normalizedName = name.trim().toLowerCase()
  const normalizedDose = dose.trim().toLowerCase()
  const existing = catalog.find((item) => item.name.trim().toLowerCase() === normalizedName && item.dose.trim().toLowerCase() === normalizedDose)
  if (existing) {
    logger.info('medicine.catalog', 'Reusing existing catalog entry', { catalogId: existing.id, name, dose })
    return { catalog, entry: existing }
  }
  const entry: MedicineCatalogEntry = { id: `catalog-${Date.now()}`, name: name.trim(), dose: dose.trim(), photo }
  logger.info('medicine.catalog', 'Created new catalog entry', { catalogId: entry.id, name, dose })
  return { catalog: [...catalog, entry], entry }
}
```

`resolveMedicine` is the **only** place display code reads a medicine's
name/dose/photo from now on — don't let any component re-implement this
lookup inline.

## Changes to `components/pillpal-app.tsx`

1. Add `const [catalog, setCatalog] = useState(initialCatalog)` alongside the
   existing state (and include it in the persisted-state bundle from
   `01-persistence-layer.md` — that step must read `catalog` too; if you do
   this step before step 01, add it directly to `PersistedState` yourself).
2. `addMedicine(patientId, medicine)` and `updateMedicine(patientId,
   medicineId, details)` **keep their existing external signature** — callers
   in `pillpal-workspace.tsx` still submit `{ name, cue, dose, schedule,
   nicknames, photo }` (no UI form changes needed). Internally, each now:
   - calls `findOrCreateCatalogEntry(catalog, details.name, details.dose,
     details.photo)`,
   - calls `setCatalog(result.catalog)` if a new entry was created,
   - stores `{ id, catalogId: result.entry.id, cue, schedule, nicknames,
     verifiedBy }` on the patient instead of the old flat shape.
3. Pass `catalog` as a new prop to `<PillPalWorkspace />`.

## Changes to `components/pillpal-workspace.tsx`

- Accept `catalog: MedicineCatalogEntry[]` as a new prop.
- Everywhere the component currently reads `medicine.name`, `medicine.dose`,
  or `medicine.photo` directly (the medicine list at line ~206, the match card
  at line ~197, the edit-prefill at line ~206's edit button, the candidate
  list added in step 05) — replace with `resolveMedicine(medicine,
  catalog)` and read off the resolved object.
- The "Add/Edit medicine" form's `medicineDraft` state and submit handler
  (`saveMedicine`) are **unchanged** — they still collect
  `{ name, cue, dose, schedule, nicknames, photo }` as free text/file input;
  only the edit-prefill needs to resolve the catalog fields first (today it
  reads `medicine.name` etc. directly at the "Edit" button's `onClick`).
- Matching (step 05) must resolve `verifiedMedicines` through `resolveMedicine`
  before sending `{ name, cue, dose, schedule, nicknames }` to
  `/api/voice/match` — update step 05's `matchTranscript` mapping accordingly
  if that step is implemented after this one.

## Acceptance criteria

- [ ] Adding two different patients a medicine with the same name+dose (e.g.
      "Amlodipine" / "5 mg") results in **one** catalog entry, referenced by
      both patients' `catalogId` — verify via a console log or a temporary
      inspection, not just visually.
- [ ] Adding a medicine with a new name+dose always creates a new catalog
      entry (never silently reuses an unrelated one).
- [ ] Editing an existing patient medicine's name/dose (via the existing edit
      form) creates/reuses the appropriate catalog entry and updates that
      medicine's `catalogId` — and, per existing behavior, resets
      `verifiedBy` (unchanged rule, now just operating on the new shape).
- [ ] No component other than `resolveMedicine` contains a `catalog.find(...)`
      call — grep for `catalog.find` and confirm every hit is inside
      `lib/medicine.ts`.
- [ ] The UI is visually and functionally unchanged from a user's perspective
      for everything except what step 00c also changes — this step is a pure
      internal data-model refactor plus de-duplication, not a UI change.

## Common pitfalls

- Don't make catalog entries editable in this pass — "keep it simple" means a
  caregiver who needs to correct a mistyped medicine name adds a new entry
  (old one becomes orphaned/unused, which is fine for a demo prototype) rather
  than mutating a shared entry other patients might depend on.
- Don't forget `photo` dedup is intentionally *not* part of the matching key
  (only `name`+`dose`) — two patients with the same drug should share the
  same catalog entry (and therefore the same photo) even if one of them
  happens to re-upload a slightly different photo of the same strip; the
  *first* caregiver to create the entry wins. This is a deliberate
  simplification, not an oversight — flag if this assumption is wrong.
