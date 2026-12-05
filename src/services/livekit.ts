import { supabase } from './supabase'

export type LiveKitCredentials = { url: string; token: string }

export async function requestLiveKitToken(runId: string): Promise<LiveKitCredentials> {
  if (!supabase) throw new Error('Supabase ist nicht konfiguriert.')
  const { data, error } = await supabase.functions.invoke('livekit-token', { body: { runId } })
  if (error) {
    let detail = error.message
    const context = (error as { context?: unknown }).context
    if (context instanceof Response) {
      try {
        const body = await context.clone().json() as { error?: string; message?: string }
        detail = body.error || body.message || detail
      } catch {
        // Keep the Functions client's message if the response isn't JSON.
      }
    }
    throw new Error(`LiveKit-Token konnte nicht geladen werden: ${detail}`)
  }
  if (!data?.url || !data?.token) {
    throw new Error('Der LiveKit-Token-Dienst hat keine gültigen Zugangsdaten geliefert.')
  }
  return { url: data.url as string, token: data.token as string }
}

