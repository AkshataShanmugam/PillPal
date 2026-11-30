# Step 04 — Medicine matching API route

## Context

This is the safety-critical step. `Prompt.txt` §2 Step 3 requires matching the
transcript against the patient's *caregiver-verified* medicine list using
"medicine names, nicknames, schedules, strip photographs and patient profile
context," while §3 requires explicitly distinguishing:
- **no match** ("explain that the medicine could not be identified"),
- **multiple matches** ("display and read out alternatives, let the patient
  choose, never automatically select one"),
- a single confident match.

The current `matchMedicine()` in `pillpal-workspace.tsx:70-89` does a crude
lowercase substring check against `[name, cue, nicknames].split(',')` and
`.find()`s the *first* hit — it structurally cannot express "multiple matches"
and will silently pick the wrong one of two medicines sharing a cue like
"morning tablet" (exactly the risk `Impact.txt` names as the biggest risk).
This step replaces that logic with an LLM call, constrained to only ever
choose from the ids it's given.

This step produces the API only; wiring it into the UI is step 05.

## Instructions

Create `app/api/voice/match/route.ts`.

### Request contract

```ts
type MatchRequestMedicine = { id: string; name: string; cue: string; dose: string; schedule: string; nicknames: string }
type MatchRequestBody = { transcript: string; language: string | null; medicines: MatchRequestMedicine[] }
```

Only send **verified** medicines from the client (step 05 must filter by
`medicine.verifiedBy` before calling this route — mirroring the existing rule
in `pillpal-workspace.tsx:64` that only verified medicines are matchable/
refillable). Do not re-filter inside the route — trust the caller, but do
validate shape (see below) since this is still an API boundary.

### Response contract

```ts
type MatchResponse =
  | { outcome: 'match'; medicineId: string; heardAs: string }
  | { outcome: 'multiple'; candidateIds: string[]; heardAs: string }
  | { outcome: 'no_match'; heardAs: string }
```

`heardAs` is a short, natural restatement of what the system understood the
patient to be asking about (e.g. "your morning BP tablet") — this is what
satisfies the "display the interpreted text... before confirmation"
requirement in step 05's UI (shown alongside the raw transcript from step 03).

### Route implementation

```ts
import { GroqConfigError, groqChatJSON } from '@/lib/groq'
import { logger } from '@/lib/logger'

export const runtime = 'nodejs'

const MATCH_MODEL = 'openai/gpt-oss-120b'

type MatchRequestMedicine = { id: string; name: string; cue: string; dose: string; schedule: string; nicknames: string }
type MatchRequestBody = { transcript: string; language: string | null; medicines: MatchRequestMedicine[] }
type MatchModelOutput = { outcome: 'match' | 'multiple' | 'no_match'; medicineId?: string; candidateIds?: string[]; heardAs: string }

const SYSTEM_PROMPT = `You help an elderly patient in India identify which of their own prescribed
medicines they are asking about, from a short spoken phrase that has already been transcribed to text.
The phrase may be in English, Hindi, Marathi, Tamil, Telugu, a mix of languages, or transliterated into
English script. It may contain accents, mispronunciations, or informal nicknames.

Rules you must follow exactly:
1. You may ONLY choose a medicine id from the "medicines" list given to you in the user message. Never
   invent a medicine, id, name, or dosage that is not in that list.
2. Match using each medicine's name, cue, nicknames, and schedule — treat these as a bag of alternate
   phrasings for the same medicine, including partial or paraphrased matches and natural code-switching.
3. If exactly one medicine is a clear, confident match, return outcome "match" with its id.
4. If two or more medicines are plausible matches and you cannot confidently pick one (for example, two
   medicines share a similar cue like "morning tablet"), return outcome "multiple" with all plausible
   candidate ids. Do not guess a single winner in this case.
5. If nothing in the list plausibly matches the phrase, or the phrase is too vague/unclear to match
   anything specific, return outcome "no_match".
6. Never recommend, substitute, or suggest a different medicine than what was asked about. Never invent
   or imply a dosage change.
7. "heardAs" must be a short, natural, patient-facing restatement (under 12 words) of what you understood
   them to be asking about, in English, regardless of the input language — for example "your morning BP
   tablet" or "a diabetes medicine, but I'm not sure which one".

Respond with ONLY a JSON object matching this exact shape, no other text:
{"outcome": "match" | "multiple" | "no_match", "medicineId"?: string, "candidateIds"?: string[], "heardAs": string}`

export async function POST(request: Request) {
  let body: MatchRequestBody
  try {
    body = await request.json()
  } catch (error) {
    logger.warn('api.voice.match', 'Request body was not valid JSON', { message: (error as Error).message })
    return Response.json({ error: 'Malformed request body.' }, { status: 400 })
  }

  const transcript = body.transcript?.trim()
  const medicines = Array.isArray(body.medicines) ? body.medicines : []
  if (!transcript) {
    logger.warn('api.voice.match', 'Empty transcript submitted for matching')
    return Response.json({ error: 'No transcript to match.' }, { status: 400 })
  }
  if (medicines.length === 0) {
    logger.info('api.voice.match', 'No verified medicines available to match against')
    return Response.json({ outcome: 'no_match', heardAs: transcript } satisfies { outcome: 'no_match'; heardAs: string })
  }

  const validIds = new Set(medicines.map((medicine) => medicine.id))
  const userPrompt = JSON.stringify({ transcript, language: body.language, medicines })

  try {
    const result = await groqChatJSON<MatchModelOutput>(SYSTEM_PROMPT, userPrompt, MATCH_MODEL)

    if (result.outcome === 'match' && result.medicineId && validIds.has(result.medicineId)) {
      logger.info('api.voice.match', 'Single confident match', { medicineId: result.medicineId })
      return Response.json({ outcome: 'match', medicineId: result.medicineId, heardAs: result.heardAs })
    }
    if (result.outcome === 'multiple' && result.candidateIds?.some((id) => validIds.has(id))) {
      const candidateIds = result.candidateIds.filter((id) => validIds.has(id))
      logger.info('api.voice.match', 'Multiple plausible matches', { candidateIds })
      return Response.json({ outcome: 'multiple', candidateIds, heardAs: result.heardAs })
    }
    logger.info('api.voice.match', 'No match found', { heardAs: result.heardAs })
    return Response.json({ outcome: 'no_match', heardAs: result.heardAs || transcript })
  } catch (error) {
    if (error instanceof GroqConfigError) {
      logger.error('api.voice.match', 'Groq is not configured', { message: error.message })
      return Response.json({ error: 'Medicine matching is not available right now. Please ask your caregiver for help.' }, { status: 503 })
    }
    logger.error('api.voice.match', 'Matching failed', { message: (error as Error).message })
    return Response.json({ error: 'Could not check that against your medicine list. Please try again.' }, { status: 502 })
  }
}
```

Note the defensive re-validation of `medicineId`/`candidateIds` against
`validIds` after the model responds — this is the actual enforcement of rule 1
in the prompt (an LLM can still hallucinate an id despite instructions; never
trust it blindly when the consequence is a wrong medicine).

## Acceptance criteria

- [ ] A transcript that clearly names one verified medicine (e.g. "my thyroid
      tablet is finished" against the seed data in `pillpal-types.ts`) returns
      `outcome: "match"` with the correct `medicineId`.
- [ ] A transcript ambiguous between two medicines with similar cues returns
      `outcome: "multiple"` with both ids, not a guessed single id. (Construct
      a test case manually — the seed data's three Ravi Kumar medicines have
      distinct cues, so temporarily add a second "morning" medicine via the
      UI, or test directly with a crafted request body.)
- [ ] A transcript naming an unrelated medicine (e.g. "my painkiller") against
      the seed list returns `outcome: "no_match"`.
- [ ] If the model ever returns an id not in the submitted list, the route does
      not forward it to the client as a valid outcome (falls through to
      `no_match` per the `.some(...)`/`.filter(...)` guards above).
- [ ] Empty `medicines` array (e.g. patient has nothing verified yet) returns
      `no_match` without ever calling Groq.
- [ ] 503/502 behave the same way as step 03's route for config-missing vs.
      call-failed.

## Common pitfalls

- JSON mode on Groq (`response_format: {type: "json_object"}`) still requires
  the prompt to actually instruct the model to output JSON — the system
  prompt above does this explicitly; don't drop that line if you tweak wording.
- Keep `temperature: 0` (already set in `lib/groq.ts`'s `groqChatJSON`) — this
  is a deterministic classification task, not a creative one.
- Don't let this route accept or use a photo/image field — image matching is
  explicitly out of scope (the spec uses the photo for the *patient's visual
  confirmation*, step 05's UI concern, not for the matching model).
