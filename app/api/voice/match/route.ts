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
    return Response.json({ outcome: 'no_match', heardAs: transcript })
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
