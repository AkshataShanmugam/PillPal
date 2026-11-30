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
