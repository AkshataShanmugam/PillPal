# Step 01 — localStorage persistence

## Context

Right now all app state lives in `useState` inside
`components/pillpal-app.tsx:26-32` (`profiles`, `patients`, `patientLinks`,
`refills`, `activeProfileId`, `selectedPatientId`), seeded from
`initialProfiles`/`initialPatients`/`initialPatientLinks` in
`components/pillpal-types.ts`. Reloading the page wipes everything. The user
asked for this to survive a reload via `localStorage` (single browser only —
no backend, consistent with the prototype's scope per `Plan/00-overview.md`).

**If `00b-medicine-catalog.md` has already landed when you do this step**,
`pillpal-app.tsx` will also have a seventh piece of state, `catalog`
(`MedicineCatalogEntry[]`) — include it in `PersistedState` and both effects
below exactly like the other six. If you do this step *before* 00b, add
`catalog` to `PersistedState` yourself when 00b introduces it rather than
leaving it unpersisted.

`components/pillpal-entry.tsx:66` currently tells the user: *"Demo only:
profiles and changes reset when this page is reloaded."* — this line must be
corrected once persistence lands (see Acceptance Criteria).

## Instructions

1. Create `lib/storage.ts` with two generic, reusable helpers (do not special
   case PillPal's shape here — keep it a generic key/value JSON helper so it
   isn't duplicated if another feature needs storage later):

   ```ts
   import { logger } from '@/lib/logger'

   export function loadFromStorage<T>(key: string): T | null {
     if (typeof window === 'undefined') return null
     try {
       const raw = window.localStorage.getItem(key)
       if (!raw) return null
       return JSON.parse(raw) as T
     } catch (error) {
       logger.warn('storage.load', 'Failed to read from localStorage', { key, message: (error as Error).message })
       return null
     }
   }

   export function saveToStorage<T>(key: string, value: T) {
     if (typeof window === 'undefined') return
     try {
       window.localStorage.setItem(key, JSON.stringify(value))
     } catch (error) {
       logger.warn('storage.save', 'Failed to write to localStorage', { key, message: (error as Error).message })
     }
   }
   ```

   This depends on `lib/logger.ts` from step 02 — if you execute this step
   before step 02, create a minimal `lib/logger.ts` now (see step 02's exact
   contents) rather than inlining `console.*` here, so step 02 doesn't have to
   come back and refactor this file.

2. In `components/pillpal-app.tsx`:
   - Define one versioned storage key at module scope: `const STORAGE_KEY = 'pillpal:v1:state'`.
   - Define a `PersistedState` type matching exactly the state pieces in play
     (`profiles`, `patients`, `patientLinks`, `refills`, `activeProfileId`,
     `selectedPatientId`, plus `catalog` if `00b-medicine-catalog.md` has
     landed).
   - Keep the `useState` initializers exactly as they are today (defaults from
     `initial*`) — **do not** lazy-initialize from storage inside
     `useState(() => ...)`. This avoids an SSR/client hydration mismatch
     (server always renders the same defaults).
   - Add one `useEffect(() => { ... }, [])` that runs once on mount: read
     `loadFromStorage<PersistedState>(STORAGE_KEY)`, and if present, call every
     setter with the saved values. Log whether a saved session was found.
   - Add a second `useEffect` that runs whenever any piece of state changes,
     and calls `saveToStorage(STORAGE_KEY, { profiles, patients, patientLinks, refills, activeProfileId, selectedPatientId, catalog })`
     (drop `catalog` from this call if 00b hasn't landed yet).
   - Both effects go in `pillpal-app.tsx` only — no other component should
     touch storage directly.

3. Update the stale copy:
   - `components/pillpal-entry.tsx:66` — change "Demo only: profiles and
     changes reset when this page is reloaded." to something accurate, e.g.
     "Demo only: data is saved in this browser only (not on a server), and
     phone lookup is not authentication — there is no OTP or account
     security." Keep the rest of that sentence (no SMS/calls disclaimer)
     unchanged.
   - Check `components/pillpal-role-select.tsx` too for the same claim — but
     recall that file is dead code slated for deletion in step 07, so don't
     bother fixing it there, just don't let it confuse you into thinking it's
     live.

## Acceptance criteria

- [ ] Creating a patient/medicine, verifying a medicine, creating a refill,
      switching profiles, etc., then **reloading the browser tab**, leaves the
      app in the same state (same profiles/medicines/refills/selected
      patient).
- [ ] A completely fresh browser profile (no localStorage key yet) still loads
      the original demo seed data with no console errors.
- [ ] No React hydration warning appears in the browser console on first load.
- [ ] Corrupting the storage value (e.g. `localStorage.setItem('pillpal:v1:state','not json')` in devtools) and reloading does **not** crash the app — it falls back to the seed data and logs a warning.
- [ ] The "resets when reloaded" claim in the UI copy is gone/corrected.

## Common pitfalls

- Don't read `window.localStorage` during render or inside a `useState`
  initializer — only inside `useEffect` — or you'll get a Next.js SSR crash
  (`window is not defined`) or a hydration mismatch warning.
- `JSON.parse`/`JSON.stringify` round-trip is fine for all current types here
  (no `Date`/`Map`/`Set` in state — `createdAt` on refills is already stored as
  an ISO string).
- Don't add a "clear demo data" button or any other new UI unless asked — out
  of scope for this step.
