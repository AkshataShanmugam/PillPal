# Running PillPal locally

Verified working on this machine: Node v20.16.0, Windows, pnpm 12.3.4.

## 1. Prerequisites

- **Node.js 18+** (v20 confirmed working).
- **pnpm 12.3.4** — the exact version pinned in `package.json`'s
  `"packageManager"` field. This matters: an older pnpm (e.g. 9.x) fails
  immediately on this repo with `ERROR packages field missing or empty`,
  because `pnpm-workspace.yaml` here has no `packages:` list, which pnpm 9
  requires but pnpm 12 does not.

If `pnpm -v` doesn't print `12.3.4`, install the right version:

```powershell
npm install -g pnpm@12.3.4
pnpm -v   # should print 12.3.4
```

(`corepack prepare pnpm@12.3.4 --activate` is the "normal" way to do this, but
on at least one Windows setup it failed with a signature-verification error
from npm's registry — `npm install -g pnpm@12.3.4` is the reliable fallback.)

## 2. Install dependencies

```powershell
pnpm install
```

If this fails with `ERR_PNPM_TARBALL_FETCH_TARBALL` / "operation timed out",
that's a transient network blip fetching a package tarball — just re-run
`pnpm install`, it resumes from what's already cached.

## 3. Environment variables

Copy `.env.example` to `.env` (if you don't already have one) and set:

```
GROQ_API_KEY=your-groq-api-key-here
```

`.env` is already gitignored (`.env*` in `.gitignore`) — never commit it.

> As of this writing the key is present and unused by the base app (no voice
> AI is wired up yet — see `Plan/` for the work that connects it).

## 4. Run the dev server

```powershell
pnpm dev
```

Expected output:

```
▲ Next.js 16.4.6 (Turbopack)
- Local:         http://localhost:3000
- Network:       http://<your-lan-ip>:3000
✓ Ready in ~5s
```

Open **http://localhost:3000** — you should land on the PillPal entry screen
(sample profile picker / sign-in / register). Verified: a plain `GET /`
returns `HTTP 200`.

Stop the server with `Ctrl+C` in the terminal it's running in.

## 5. Production build (optional sanity check)

```powershell
pnpm build
pnpm start
```

`next.config.mjs` sets `typescript: { ignoreBuildErrors: true }`, so a type
error won't fail the build — still read the build output for warnings.

## 6. Quick smoke test checklist

- [ ] `pnpm install` completes with no errors.
- [ ] `pnpm dev` prints `✓ Ready` and a `Local:` URL.
- [ ] The URL loads the PillPal entry screen in a browser with no console
      errors.
- [ ] Picking a sample profile (patient / caregiver / pharmacist) reaches the
      workspace screen.

## Notes

- Next.js 16 auto-generates `AGENTS.md` at the repo root on first `next dev`
  run (an AI-agent-facing file, unrelated to this project's own `Plan/`
  folder) — this is expected and harmless; it's untracked by git.
- Voice recording (once wired up per `Plan/05-voice-flow-ui-integration.md`)
  requires a secure context — `localhost` is fine, but testing from another
  device over your LAN IP will not get microphone access without HTTPS.
