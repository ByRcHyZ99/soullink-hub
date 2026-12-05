import { createSupabaseContext } from 'npm:@supabase/server@1'
import { AccessToken } from 'npm:livekit-server-sdk@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const { data: context, error: authError } = await createSupabaseContext(request, { auth: 'user' })
  if (authError || !context?.userClaims?.id) {
    return json({ error: authError?.message || 'Anmeldung erforderlich.' }, authError?.status || 401)
  }

  let body: { runId?: unknown }
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Ungültige Anfrage.' }, 400)
  }
  if (typeof body.runId !== 'string' || !/^[0-9a-f-]{36}$/i.test(body.runId)) {
    return json({ error: 'Ungültige Run-ID.' }, 400)
  }

  const userId = context.userClaims.id
  const { data: membership, error: membershipError } = await context.supabase
    .from('run_players')
    .select('run_id')
    .eq('run_id', body.runId)
    .eq('user_id', userId)
    .maybeSingle()
  if (membershipError || !membership) return json({ error: 'Du bist kein Mitglied dieses Runs.' }, 403)

  const liveKitUrl = Deno.env.get('LIVEKIT_URL')
  const apiKey = Deno.env.get('LIVEKIT_API_KEY')
  const apiSecret = Deno.env.get('LIVEKIT_API_SECRET')
  if (!liveKitUrl || !apiKey || !apiSecret) {
    return json({ error: 'LiveKit-Zugangsdaten fehlen in den Edge Function Secrets.' }, 503)
  }

  const { data: profile } = await context.supabase.from('profiles').select('username').eq('id', userId).maybeSingle()
  const roomName = `soullink-${body.runId}`
  const token = new AccessToken(apiKey, apiSecret, {
    identity: userId,
    name: profile?.username || 'Trainer',
    ttl: '1h',
  })
  token.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  })

  return json({ url: liveKitUrl, token: await token.toJwt() })
})

