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
