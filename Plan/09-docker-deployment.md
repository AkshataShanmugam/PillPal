# Step 09 — Docker deployment (hackathon build requirements)

## Context

`OriginalDocs/BuildRequirements.md` is the hackathon's "your code on GitHub"
checklist — the judges start the app from a single `docker compose up`, with
no secrets of their own added. Six requirements, each addressed below.

## What was implemented

- **`Dockerfile`** — single-stage `node:20-alpine` build: installs the exact
  pinned `pnpm@12.3.4` via `npm install -g` (not `corepack`, which hit a
  signature-verification error on this machine's npm registry mirror during
  local testing — `npm install -g pnpm@12.3.4` is the version already proven
  reliable in `RUNNING.md`), installs dependencies, runs `pnpm build`, then
  `CMD ["pnpm", "start"]` (`next start`) on port 3000.
- **`.dockerignore`** — excludes `node_modules`, `.next`, `.env*` (except
  `.env.example`), git metadata, and the `Plan`/`OriginalDocs`/`RUNNING.md`
  docs that don't belong in the image.
- **`docker-compose.yml`** — one service, `build: .`, `ports: ["3000:3000"]`,
  and `GROQ_API_KEY=${GROQ_API_KEY:-}` (defaults to empty string if the host
  has no `.env` and no exported var — compose does not error in that case,
  satisfying "must start without a `.env` file").

## Mapping to each checklist item

- [ ] **Public GitHub repo** — out of this plan's control; a repo-hosting
      setting, not a code change.
- [x] **`docker-compose.yml` starts the app with one command** —
      `docker compose up --build`.
- [x] **Exposes the app on a mapped port, not a default server page** —
      `3000:3000`; `next start` serves the actual app at `/`, not a generic
      landing page.
- [x] **Starts and shows the main screen with no secret keys** — `GROQ_API_KEY`
      is only read inside `lib/groq.ts`'s `requireApiKey()`, called solely from
      the two `app/api/voice/*` route handlers — never at module load, never
      by `app/page.tsx`/`app/layout.tsx`. The entry/workspace screens render
      fully without it; only a voice request without a configured key returns
      the existing "Voice recognition is not available right now... ask your
      caregiver" (503) message instead of crashing, per
      `03-speech-to-text-api.md` / `04-medicine-matching-api.md`'s original
      design — this requirement was already satisfied by that earlier
      architecture decision, not something new added here.
- [x] **`.env.example` with placeholders; starts without a real `.env`** —
      `.env.example` already existed (step 02); confirmed no code path
      requires `.env` to exist (Next.js tolerates a missing `.env` file; only
      `process.env.GROQ_API_KEY` being `undefined` matters, handled above).
- [x] **~300+ lines of original code** — comfortably exceeded; `git diff --stat`
      on tracked files alone shows 357 insertions, before counting the new
      untracked files (`lib/groq.ts`, `lib/logger.ts`, `lib/medicine.ts`,
      `lib/storage.ts`, both `app/api/voice/*/route.ts` files).

## Verification performed

- `docker compose config --no-interpolate` — validated the compose file
  parses correctly and maps port 3000 as expected, without triggering
  variable interpolation (which would otherwise risk echoing `GROQ_API_KEY`
  into terminal output — avoided deliberately).
- **Not performed:** an actual `docker compose up --build` run. Docker
  Desktop's daemon was not running on this machine, and starting it was
  explicitly declined when offered. If this is tested later and the build
  fails, the most likely culprits to check first are: a Windows-specific
  dependency that doesn't have a Linux/Alpine binary (none expected — this
  project has no native/binary npm dependencies), or a `pnpm-lock.yaml`
  drift against `package.json` (unlikely, nothing in this session edited
  dependencies).

## Common pitfalls (for whoever runs this for real)

- Don't add `env_file: .env` to `docker-compose.yml` — that makes compose
  *require* the file to exist, which directly violates "must start without a
  `.env` file." The current `environment:` + `${VAR:-}` default pattern is
  the correct way to make it optional.
- If testing locally with a real key, either export `GROQ_API_KEY` in the
  shell before `docker compose up`, or create a root `.env` with
  `GROQ_API_KEY=...` — compose automatically picks up a `.env` file in the
  project directory for variable substitution without needing `env_file:`.
