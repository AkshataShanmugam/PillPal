# Step 05 — Wire the voice flow UI to the new APIs

## Context

This is the step that actually makes the app "voice-first" per the spec. It
replaces the browser-native `webkitSpeechRecognition` matching flow in
`components/pillpal-workspace.tsx` with: record mic audio → `POST
/api/voice/transcribe` (step 03) → show interpreted text → `POST
/api/voice/match` (step 04) → render match / multiple-candidates / no-match →
existing YES/NO confirm → existing refill flow (unchanged).

Current code being replaced, all in `components/pillpal-workspace.tsx`:
- `matchMedicine(transcript)` (lines 70-89) — the naive substring matcher and
  TTS read-back. **Keep the TTS read-back behavior**, but it now fires only
  after a server-confirmed match, and only after the interpreted-text is shown.
- `startVoice()` (lines 91-110) — the raw `webkitSpeechRecognition` setup.
  **Replace entirely** with `MediaRecorder`-based capture.
- The sample-phrase button (line 196) currently calls `matchMedicine(...)`
  directly with hardcoded local text — it must still work, but should feed the
  *same* code path as a real recording (call the match API with that text),
  not have its own parallel logic. Don't duplicate matching logic between the
  two entry points.
- The match card UI (line 197) and refill-confirm UI (line 198) — mostly
  reusable as-is, but need a new "multiple candidates" rendering state and a
  transcript-preview element above them.
- `RecognitionResultEvent`/`SpeechRecognizer` types at the bottom of the file
  (lines 229-239) — delete, no longer used.

## Instructions

### 1. New state shape

Replace the existing `matchedMedicine`, `confirmed`, `listening` state trio
with a small explicit state machine so every spec-required case (`Prompt.txt`
§3) has a distinct, renderable state:

```ts
type VoiceStage =
  | { stage: 'idle' }
  | { stage: 'recording' }
  | { stage: 'transcribing' }
  | { stage: 'matching'; transcript: string }
  | { stage: 'heard'; transcript: string; heardAs: string; matchedMedicine: PillPalMedicine }
  | { stage: 'heard-multiple'; transcript: string; heardAs: string; candidates: PillPalMedicine[] }
  | { stage: 'no-match'; transcript: string; heardAs: string }
  | { stage: 'no-speech' }
  | { stage: 'error'; message: string }
  | { stage: 'confirmed'; matchedMedicine: PillPalMedicine }

const [voice, setVoice] = useState<VoiceStage>({ stage: 'idle' })
```

This replaces `matchedMedicine`/`confirmed`/`listening` everywhere in the file
— update every reference (the "No/Yes" buttons, the refill-confirm block, the
`startVoice`/`matchMedicine` call sites, and `onSelectPatient`'s reset-on-switch
calls at lines 177/189/197 which currently do
`setMatchedMedicine(null); setConfirmed(false)`).

### 2. Recording (replaces `startVoice`)

```ts
const MAX_RECORDING_MS = 12_000
const mediaRecorderRef = useRef<MediaRecorder | null>(null)

async function startRecording() {
  logger.info('workspace.voice', 'Recording requested')
  setNotice('')
  setVoice({ stage: 'recording' })
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const recorder = new MediaRecorder(stream)
    const chunks: BlobPart[] = []
    recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data) }
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop())
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
      void transcribeAndMatch(blob)
    }
    mediaRecorderRef.current = recorder
    recorder.start()
    window.setTimeout(() => { if (recorder.state === 'recording') recorder.stop() }, MAX_RECORDING_MS)
  } catch (error) {
    logger.warn('workspace.voice', 'Microphone access failed', { message: (error as Error).message })
    setVoice({ stage: 'error', message: 'I couldn’t access the microphone. Check your browser’s microphone permission and try again, or ask your caregiver for help.' })
  }
}

function stopRecording() {
  mediaRecorderRef.current?.stop()
}
```

Tap-to-start/tap-to-stop (not push-to-talk/hold), with an auto-stop safety net
at `MAX_RECORDING_MS` so a patient who forgets to tap stop isn't stuck — the mic
button's `onClick` should call `startRecording` when `voice.stage === 'idle'`
(or any terminal state) and `stopRecording` when `voice.stage === 'recording'`.

### 3. `transcribeAndMatch` — the one shared path for both real speech and the sample-phrase button

```ts
async function transcribeAndMatch(audio: Blob) {
  setVoice({ stage: 'transcribing' })
  try {
    const form = new FormData()
    form.append('audio', audio, 'speech.webm')
    const response = await fetch('/api/voice/transcribe', { method: 'POST', body: form })
    const data = await response.json()
    if (!response.ok) {
      logger.warn('workspace.voice', 'Transcription request failed', { status: response.status })
      setVoice({ stage: 'error', message: data.error || 'Could not understand the audio. Please try again.' })
      return
    }
    if (data.empty) {
      setVoice({ stage: 'no-speech' })
      return
    }
    await matchTranscript(data.text, data.language)
  } catch (error) {
    logger.error('workspace.voice', 'Transcription request threw', { message: (error as Error).message })
    setVoice({ stage: 'error', message: 'Connection problem. Check your internet and try again, or ask your caregiver for help.' })
  }
}

async function matchTranscript(transcript: string, language: string | null) {
  if (!patient) return
  setVoice({ stage: 'matching', transcript })
  try {
    const response = await fetch('/api/voice/match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript, language, medicines: verifiedMedicines.map(({ id, name, cue, dose, schedule, nicknames }) => ({ id, name, cue, dose, schedule, nicknames })) }),
    })
    const data = await response.json()
    if (!response.ok) {
      logger.warn('workspace.voice', 'Matching request failed', { status: response.status })
      setVoice({ stage: 'error', message: data.error || 'Could not check your medicines right now.' })
      return
    }
    if (data.outcome === 'match') {
      const medicine = verifiedMedicines.find((item) => item.id === data.medicineId)
      if (!medicine) { setVoice({ stage: 'no-match', transcript, heardAs: data.heardAs }); return }
      setVoice({ stage: 'heard', transcript, heardAs: data.heardAs, matchedMedicine: medicine })
      speak(`${data.heardAs}. ${medicine.name}, ${medicine.dose}. Is this the medicine you mean?`)
      return
    }
    if (data.outcome === 'multiple') {
      const candidates = verifiedMedicines.filter((item) => data.candidateIds.includes(item.id))
      setVoice({ stage: 'heard-multiple', transcript, heardAs: data.heardAs, candidates })
      speak(`I found more than one possible match for ${data.heardAs}. Please choose the right one.`)
      return
    }
    setVoice({ stage: 'no-match', transcript, heardAs: data.heardAs })
  } catch (error) {
    logger.error('workspace.voice', 'Matching request threw', { message: (error as Error).message })
    setVoice({ stage: 'error', message: 'Connection problem. Check your internet and try again, or ask your caregiver for help.' })
  }
}

function speak(message: string) {
  if (!('speechSynthesis' in window) || !patient) return
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(message)
  utterance.lang = speechLocales[patient.language] ?? 'en-IN'
  window.speechSynthesis.speak(utterance)
}
```

The sample-phrase button's `onClick` becomes:
`() => matchTranscript(verifiedMedicines[0]?.nicknames.split(',')[0] || verifiedMedicines[0]?.name || '', null)`
— i.e. it skips straight to `matchTranscript` (no fake audio needed), proving
it reuses the exact same matching path a real recording would use.

### 4. Choosing from "multiple" candidates

When `voice.stage === 'heard-multiple'`, render each candidate as a button
(reusing the existing medicine card visual language, e.g. a list of
`pp-candidate-item` buttons showing `cue` + `name · dose` + the strip photo
if present). Clicking one transitions to
`setVoice({ stage: 'heard', transcript, heardAs: candidate.cue, matchedMedicine: candidate })`
and calls `speak(...)` the same way the single-match path does. **The patient
always makes the final choice** — there is no "pick the first candidate"
auto-selection anywhere.

### 5. Render states (JSX, replacing the voice panel body at lines 196-199)

Map each `voice.stage` to UI, all inside the existing `pp-voice-panel`:
- `idle` — current default: mic button + sample-phrase button.
- `recording` — mic button shows a "listening"/pulsing state (reuse
  `.listening` class already defined in `app/globals.css:251`) + a "Tap to stop" caption, `onClick` calls `stopRecording`.
- `transcribing` / `matching` — a small inline "Checking your medicines…" /
  "Listening to what you said…" status line (reuse `.pp-workspace-notice`
  styling) — do not block the whole panel, keep it lightweight.
- `heard` — **new**: a line showing the raw transcript plus `heardAs` (e.g.
  "I heard: '...' — sounds like **your morning BP tablet**"), *then* the
  existing match card with the photo and YES/NO buttons (reuse
  `.pp-match-card`). This is what satisfies "display interpreted text... and
  show the matching photograph before confirmation."
  - **YES** → `setVoice({ stage: 'confirmed', matchedMedicine })`, existing
    refill-confirm block renders from there exactly as today (reuse
    `startRefill`, just read `matchedMedicine` off `voice.stage === 'confirmed'`
    instead of the old separate state vars).
  - **NO** → `setVoice({ stage: 'idle' })` + notice "No problem. I won't
    request a refill." (unchanged copy from today).
- `heard-multiple` — transcript line + `heardAs` + the list of candidate
  buttons from step 4. No TTS auto-plays a specific medicine's dose here (only
  the generic "more than one match" prompt) since nothing is confirmed yet.
- `no-match` — notice: "I couldn't match that to one of your verified
  medicines. You can try again, or call your care team below." (point at the
  existing `pp-call-family` section, already rendered right below for
  patients).
- `no-speech` — notice: "I didn't hear anything. Please try again, speak a
  little louder, or move somewhere quieter." (the literal background-noise
  case from the spec).
- `error` — notice: `voice.message` verbatim (already written to be
  user-facing by `transcribeAndMatch`/`startRecording`/`matchTranscript`).

### 6. CSS additions (`app/globals.css`)

Add minimal new classes near the existing `.pp-match-card` block
(`app/globals.css:254-262`), following the same visual language (border
`#e8eee5`, radius `12px`, background `#f6f8f3`):
- `.pp-transcript-preview` — small text block for the raw transcript + heardAs line.
- `.pp-candidate-list` / `.pp-candidate-item` — a vertical list of tappable
  candidate buttons, each sized like a large touch target (min-height 48px+,
  consistent with the rest of the accessible/large-button requirement in
  `Prompt.txt` §4).

### 7. Logging

Every new function above already includes a `logger.info/warn/error` call at
its key decision points (recording start/fail, transcription result, matching
outcome) — keep these; this is also what step 07 will audit for completeness
across the rest of the file.

### 8. Delete now-dead code

- Remove `matchMedicine`, `startVoice`, and the `RecognitionResultEvent`/
  `SpeechRecognizer` types at the bottom of `pillpal-workspace.tsx`.
- Remove the `listening`/`matchedMedicine`/`confirmed` `useState` declarations.

## Acceptance criteria

- [ ] Tapping the mic button requests microphone permission (first time), then
      records; tapping again (or after `MAX_RECORDING_MS`) stops and the flow
      proceeds automatically to transcription.
- [ ] The raw transcript is visibly shown to the patient before any YES/NO
      confirmation is possible (never skips straight to a dose read-back).
- [ ] A transcript matching two seeded-similar medicines (test by temporarily
      giving two medicines overlapping cues) renders the candidate-list state,
      and picking one correctly proceeds to the YES/NO card for that one.
- [ ] A transcript matching nothing shows the no-match notice and does **not**
      populate a match card.
- [ ] Denying microphone permission shows the `error` state with the
      permission-specific message, not a generic crash.
- [ ] The sample-phrase button still works and visibly goes through the same
      `transcribing`/`matching` → `heard` states (minus the actual audio
      recording step) — confirm by checking the console logs show
      `workspace.voice` matching-path logs for both entry points.
- [ ] Switching patients (via `onSelectPatient`) resets `voice` back to
      `{ stage: 'idle' }`.
- [ ] No leftover references to `webkitSpeechRecognition`, `matchMedicine`,
      `startVoice`, `SpeechRecognizer` remain in the file (`grep -rn
      "SpeechRecognition\|SpeechRecognizer" components/`).

## Common pitfalls

- `MediaRecorder`'s default mimeType varies by browser (Chrome: `audio/webm`,
  Safari: often unsupported or `audio/mp4`) — don't hardcode
  `audio/webm` when constructing the recorder itself; only use it as the
  fallback label when building the final `Blob`/filename. If
  `MediaRecorder` itself is unsupported, catch that in `startRecording`'s
  try/catch and show the same microphone-unavailable `error` state.
- Getting user media requires a secure context (`https://` or `localhost`) —
  fine for local dev, but call this out if testing from another device on the
  LAN by IP.
- Don't forget to stop all `MediaStreamTrack`s (`stream.getTracks().forEach(t
  => t.stop())`) after recording — otherwise the browser's mic-in-use
  indicator stays on.
- Keep `verifiedMedicines` (already computed at line 64 in the current file)
  as the single source of truth for what's matchable — don't let the match API
  see unverified medicines, mirroring the existing refill-eligibility rule.
