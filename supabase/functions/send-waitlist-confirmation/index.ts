import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { sendAppEmail } from '../_shared/send-app-email.ts'

// Sends the waitlist confirmation to an address that was just added to the
// waitlist. The recipient must exist in the waitlist table (trusted data), so
// this cannot be used to email arbitrary addresses.
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  let email = ''
  try {
    const body = await req.json()
    email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  } catch {
    return json({ error: 'Invalid JSON' }, 400)
  }
  if (!email || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: 'Invalid email' }, 400)
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString()
  const { data: row, error } = await supabase
    .from('waitlist')
    .select('email, language')
    .eq('email', email)
    .gte('created_at', since)
    .maybeSingle()
  if (error) return json({ error: 'Lookup failed' }, 500)
  if (!row) return json({ error: 'Not found' }, 404)

  const language = row.language === 'en' ? 'en' : 'it'
  try {
    const result = await sendAppEmail(supabase, {
      templateName: `waitlist-confirmation-${language}`,
      recipientEmail: email,
      idempotencyKey: `waitlist-${email}`,
    })
    return json(result)
  } catch (e) {
    console.error('waitlist confirmation failed', e instanceof Error ? e.message : String(e))
    return json({ error: 'Send failed' }, 500)
  }
})
