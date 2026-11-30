# Step 02 — Shared Groq client + logger

## Context

`GROQ_API_KEY` already exists in `.env` (gitignored by the existing
`.env*` rule in `.gitignore`) but nothing in the codebase reads it. Two
upcoming route handlers (steps 03 and 04) both need to call Groq's
OpenAI-compatible REST API (`https://api.groq.com/openai/v1`). To avoid
duplicating fetch/error-handling/logging logic across those two routes, build
one shared client module here, plus the shared logger the rest of the plan
(including step 01) depends on.

No new npm dependency is being added — Groq's API is OpenAI-compatible and
small enough to call with the built-in `fetch`.

## Instructions

### 1. `lib/logger.ts`

A tiny, reusable, leveled logger used by both server (route handlers) and
client (React components) code — `console.*` works in both environments.

```ts
type LogLevel = 'info' | 'warn' | 'error'

function emit(level: LogLevel, scope: string, message: string, data?: Record<string, unknown>) {
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] [${scope}] ${message}`
  if (level === 'error') data ? console.error(line, data) : console.error(line)
  else if (level === 'warn') data ? console.warn(line, data) : console.warn(line)
  else data ? console.log(line, data) : console.log(line)
}

export const logger = {
  info: (scope: string, message: string, data?: Record<string, unknown>) => emit('info', scope, message, data),
  warn: (scope: string, message: string, data?: Record<string, unknown>) => emit('warn', scope, message, data),
  error: (scope: string, message: string, data?: Record<string, unknown>) => emit('error', scope, message, data),
}
```

`scope` convention: dot-separated, mirroring the module, e.g.
`'groq.transcribe'`, `'api.voice.match'`, `'app.addPatient'`. Keep this
consistent across every step so logs are greppable.

### 2. `lib/groq.ts` (server-only — never import this from a Client Component)

```ts
import { logger } from '@/lib/logger'

const GROQ_BASE_URL = 'https://api.groq.com/openai/v1'

export class GroqConfigError extends Error {}

function requireApiKey(): string {
  const key = process.env.GROQ_API_KEY
  if (!key) throw new GroqConfigError('GROQ_API_KEY is not set on the server')
  return key
}

export async function groqTranscribe(
  audio: Blob,
  filename: string,
  model: string,
): Promise<{ text: string; language: string | null }> {
  const apiKey = requireApiKey()
  const form = new FormData()
  form.append('file', audio, filename)
  form.append('model', model)
  form.append('response_format', 'verbose_json')

  logger.info('groq.transcribe', 'Sending audio for transcription', { model, filename, sizeBytes: audio.size })
  const response = await fetch(`${GROQ_BASE_URL}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  })
  if (!response.ok) {
    const errorText = await response.text()
    logger.error('groq.transcribe', 'Groq transcription request failed', { status: response.status, errorText })
    throw new Error(`Groq transcription failed with status ${response.status}`)
  }
  const data = (await response.json()) as { text?: string; language?: string }
  logger.info('groq.transcribe', 'Transcription received', { language: data.language, textLength: data.text?.length ?? 0 })
  return { text: data.text ?? '', language: data.language ?? null }
}

export async function groqChatJSON<T>(systemPrompt: string, userPrompt: string, model: string): Promise<T> {
  const apiKey = requireApiKey()
  logger.info('groq.chat', 'Sending chat completion request', { model })
  const response = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  })
  if (!response.ok) {
    const errorText = await response.text()
    logger.error('groq.chat', 'Groq chat completion request failed', { status: response.status, errorText })
    throw new Error(`Groq chat completion failed with status ${response.status}`)
  }
  const data = await response.json()
  const content = data.choices?.[0]?.message?.content
  if (!content) {
    logger.error('groq.chat', 'Groq chat completion returned no content', { data })
    throw new Error('Groq chat completion returned no content')
  }
  logger.info('groq.chat', 'Chat completion received', { contentLength: content.length })
  return JSON.parse(content) as T
}
```

Notes:
- `groqTranscribe` and `groqChatJSON` are the **only** two Groq call shapes
  needed for this whole plan (steps 03 and 04 each use exactly one). Don't
  build a generic multi-purpose Groq SDK wrapper beyond this — it would be
  speculative for functionality nothing else needs yet.
- `GroqConfigError` is a distinct type so route handlers can tell "key missing"
  (→ 503, "service not configured") apart from "Groq call failed" (→ 502,
  "try again").
- Whisper's `verbose_json` response format includes a top-level `language`
  field auto-detected from the audio — this is what lets step 03 report the
  detected language without us ever passing a language hint (needed for
  genuine code-switch/accent handling per `Prompt.txt`).

### 3. Env var documentation

Add a short section to `README.md`'s "Technology" area (or a new
`.env.example` file — prefer `.env.example` since `.env` itself is gitignored
and the repo has no example file yet) documenting the single required variable:

```
GROQ_API_KEY=your-groq-api-key-here
```

## Acceptance criteria

- [ ] `lib/logger.ts` and `lib/groq.ts` exist, compile with `tsc --noEmit`
      (or `pnpm build`), and have no runtime dependency on browser-only globals.
- [ ] `lib/groq.ts` is never imported from any file marked `'use client'`.
- [ ] Calling `groqTranscribe`/`groqChatJSON` with `GROQ_API_KEY` unset throws
      `GroqConfigError` before attempting any network call (verify by
      temporarily unsetting the env var and hitting one of the step 03/04
      routes once they exist).
- [ ] A `.env.example` (or README section) exists so a teammate without the
      current `.env` knows what to set.

## Common pitfalls

- Next.js only loads `.env` for server-side code automatically; a var must be
  prefixed `NEXT_PUBLIC_` to reach the client bundle. **Never** add that prefix
  to `GROQ_API_KEY` — it must stay server-only.
- `FormData`/`Blob` are both available in the Node.js runtime Next.js uses by
  default for Route Handlers — no need to set `export const runtime = 'edge'`
  or add a multipart-parsing library.
- Don't swallow the Groq error body — logging `errorText` is what will make
  debugging a 4xx from Groq (bad model name, invalid key, payload too large)
  tractable later.
