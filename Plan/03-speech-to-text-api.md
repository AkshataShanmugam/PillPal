# Step 03 — Speech-to-text API route

## Context

`Prompt.txt` §2 Step 2-3 requires converting speech to text and identifying the
language, supporting "regional pronunciation, accents, pauses and mixed-language
speech." The current implementation uses the browser's native
`webkitSpeechRecognition` directly inside `pillpal-workspace.tsx` — it depends
entirely on whichever engine the browser vendor ships, can't reliably report a
detected language, and in many browsers (Firefox, most mobile browsers outside
Chrome) doesn't exist at all (the code already has a fallback message for
that). This step replaces that transcription step with a server route backed
by Groq Whisper, using the shared client from step 02.

This step produces the API only. Wiring the client-side recording (mic
capture) into this endpoint is step 05.

## Instructions

Create `app/api/voice/transcribe/route.ts`:

```ts
import { GroqConfigError, groqTranscribe } from '@/lib/groq'
import { logger } from '@/lib/logger'

export const runtime = 'nodejs'

const TRANSCRIBE_MODEL = 'whisper-large-v3-turbo'

export async function POST(request: Request) {
  let formData: FormData
  try {
    formData = await request.formData()
  } catch (error) {
    logger.warn('api.voice.transcribe', 'Request body was not valid form data', { message: (error as Error).message })
    return Response.json({ error: 'Expected multipart/form-data with an audio file.' }, { status: 400 })
  }

  const audio = formData.get('audio')
  if (!(audio instanceof Blob) || audio.size === 0) {
    logger.warn('api.voice.transcribe', 'No audio provided in request')
    return Response.json({ error: 'No audio was received. Please try again.' }, { status: 400 })
  }

  try {
    const { text, language } = await groqTranscribe(audio, 'speech.webm', TRANSCRIBE_MODEL)
    const trimmed = text.trim()
    if (!trimmed) {
      logger.info('api.voice.transcribe', 'Transcription came back empty — likely silence or background noise')
      return Response.json({ text: '', language, empty: true })
    }
    return Response.json({ text: trimmed, language, empty: false })
  } catch (error) {
    if (error instanceof GroqConfigError) {
      logger.error('api.voice.transcribe', 'Groq is not configured', { message: error.message })
      return Response.json({ error: 'Voice recognition is not available right now. Please ask your caregiver for help.' }, { status: 503 })
    }
    logger.error('api.voice.transcribe', 'Transcription failed', { message: (error as Error).message })
    return Response.json({ error: 'Could not understand the audio. Please try again or move somewhere quieter.' }, { status: 502 })
  }
}
```

### Response contract (client relies on this in step 05)

- `200 { text: string, language: string | null, empty: boolean }` — `empty:
  true` means Whisper returned no speech (silence/pure noise) — this is the
  "background noise" case from `Prompt.txt` §3 ("Ask patients to repeat slowly
  or move somewhere quieter. Never guess.").
- `400 { error: string }` — malformed request (no audio blob) — a client bug,
  not a user-facing voice-flow state, but still handle gracefully.
- `503 { error: string }` — `GROQ_API_KEY` missing — surface the "ask your
  caregiver" fallback per spec §3 ("Communicate unsupported speech services and
  offer alternatives or caregiver assistance").
- `502 { error: string }` — Groq call failed for any other reason (network,
  rate limit, bad audio format) — surface a retry prompt.

## Acceptance criteria

- [ ] `POST /api/voice/transcribe` with no body returns `400`.
- [ ] `POST /api/voice/transcribe` with a valid short audio clip (any language)
      returns `200` with a non-empty `text` and a `language` value.
- [ ] Temporarily unsetting `GROQ_API_KEY` and restarting the dev server makes
      the route return `503` with the caregiver-fallback message, not a 500 or
      an unhandled exception.
- [ ] A clip of only background noise / silence returns `200` with
      `empty: true` rather than throwing or returning a bogus transcript.
- [ ] The Groq API key is never present in the response body, response
      headers, or client-visible bundle (check `curl -i` output and the
      Network tab).

## Common pitfalls

- Groq's transcription endpoint caps upload size (25 MB) — irrelevant for a
  few seconds of speech, but don't architect for long recordings; step 05
  should cap recording duration client-side anyway (both for UX and to avoid
  ever approaching this).
- Don't pass a `language` field to Groq here — deliberately leaving it unset is
  what lets Whisper auto-detect and supports genuine code-switching, per the
  decision recorded in `00-overview.md` §3.
- Test with `curl` on Windows: PowerShell's `curl` is an alias for
  `Invoke-WebRequest` and does **not** support `-F`; use `curl.exe` explicitly
  (the real curl binary ships with Windows 10+) or the Bash tool's `curl`, e.g.
  `curl.exe -s -X POST http://localhost:3000/api/voice/transcribe -F "audio=@sample.webm;type=audio/webm"`.
