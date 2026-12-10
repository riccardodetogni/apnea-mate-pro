import * as React from 'npm:react@18.3.1'
import { renderAsync } from 'npm:@react-email/components@0.0.22'
import { createAuthEmailHandler } from 'npm:@lovable.dev/email-js@0.3.1'
import { SignupEmail } from '../_shared/email-templates/signup.tsx'
import { InviteEmail } from '../_shared/email-templates/invite.tsx'
import { MagicLinkEmail } from '../_shared/email-templates/magic-link.tsx'
import { RecoveryEmail } from '../_shared/email-templates/recovery.tsx'
import { EmailChangeEmail } from '../_shared/email-templates/email-change.tsx'
import { ReauthenticationEmail } from '../_shared/email-templates/reauthentication.tsx'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-lovable-signature, x-lovable-timestamp, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
}

// Configuration: per-environment values come from _shared/email-env.ts
// (edge-function secrets, falling back to production). Never hardcode a domain
// here: staging and prod share this file through the promote overlay.
import { SITE_NAME, SENDER_DOMAIN, ROOT_DOMAIN, FROM_DOMAIN, SITE_URL } from '../_shared/email-env.ts'

type Lang = 'it' | 'en'

// The app tags the redirect it hands Supabase with src=app (sign-up or reset
// started in the native app) and lang=it|en (see src/lib/authEmail.ts). A new
// sign-up has no profile yet, so this is the only language signal available.
// It reaches us inside data.url as redirect_to; match on the decoded URL rather
// than assume the URL's exact shape.
function emailContext(actionType: string, url: string | null | undefined) {
  let decoded = url ?? ''
  try {
    decoded = decodeURIComponent(decoded)
  } catch {
    /* keep the raw URL */
  }
  const lang: Lang = /[?&]lang=en\b/.test(decoded) ? 'en' : 'it'
  const fromApp = /[?&]src=app\b/.test(decoded)
  console.log('auth email context', { actionType, lang, fromApp })
  return { lang, fromApp }
}

// Supabase's link starts on supabase.co and only redirects to our site, so it
// can never open the app. For in-app requests, link to SITE_URL/auth/confirm
// instead: that path is a Universal Link (public/.well-known), the app opens on
// it and verifies the token itself (src/pages/AuthConfirm.tsx). The verify
// URL's `token` is the token hash verifyOtp({ token_hash }) takes. Null when it
// isn't there, and the email keeps Supabase's link with the code leading.
function appConfirmUrl(verifyUrl: string, type: 'signup' | 'recovery', lang: Lang): string | null {
  try {
    const tokenHash = new URL(verifyUrl).searchParams.get('token')
    if (!tokenHash) return null
    const params = new URLSearchParams({ token_hash: tokenHash, type, lang, src: 'app' })
    return `${SITE_URL}/auth/confirm?${params}`
  } catch {
    return null
  }
}

const SUBJECTS: Record<string, Record<Lang, string>> = {
  signup: { it: 'Conferma la tua email', en: 'Confirm your email' },
  recovery: { it: 'Reimposta la tua password', en: 'Reset your password' },
  invite: { it: 'Sei stato invitato', en: "You've been invited" },
  magiclink: { it: 'Il tuo link di accesso', en: 'Your login link' },
  email_change: { it: 'Conferma la tua nuova email', en: 'Confirm your new email' },
  reauthentication: { it: 'Il tuo codice di verifica', en: 'Your verification code' },
}

// Template mapping for preview mode
const EMAIL_TEMPLATES: Record<string, React.ComponentType<any>> = {
  signup: SignupEmail,
  invite: InviteEmail,
  magiclink: MagicLinkEmail,
  recovery: RecoveryEmail,
  email_change: EmailChangeEmail,
  reauthentication: ReauthenticationEmail,
}

// Sample data for preview mode ONLY (not used in actual email sending).
// URLs are baked in at scaffold time from the project's real data.
// The sample email uses a fixed placeholder (RFC 6761 .test TLD) so the Go backend
// can always find-and-replace it with the actual recipient when sending test emails,
// even if the project's domain has changed since the template was scaffolded.
const SAMPLE_PROJECT_URL = SITE_URL
const SAMPLE_EMAIL = "user@example.test"
const SAMPLE_DATA: Record<string, object> = {
  signup: {
    siteName: SITE_NAME,
    siteUrl: SAMPLE_PROJECT_URL,
    recipient: SAMPLE_EMAIL,
    confirmationUrl: SAMPLE_PROJECT_URL,
    token: '12345678',
  },
  magiclink: {
    siteName: SITE_NAME,
    confirmationUrl: SAMPLE_PROJECT_URL,
  },
  recovery: {
    siteName: SITE_NAME,
    confirmationUrl: SAMPLE_PROJECT_URL,
    token: '12345678',
  },
  invite: {
    siteName: SITE_NAME,
    siteUrl: SAMPLE_PROJECT_URL,
    confirmationUrl: SAMPLE_PROJECT_URL,
  },
  email_change: {
    siteName: SITE_NAME,
    oldEmail: SAMPLE_EMAIL,
    email: SAMPLE_EMAIL,
    newEmail: SAMPLE_EMAIL,
    confirmationUrl: SAMPLE_PROJECT_URL,
  },
  reauthentication: {
    token: '123456',
  },
}

// Preview endpoint handler - returns rendered HTML without sending email
async function handlePreview(req: Request): Promise<Response> {
  const previewCorsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, content-type',
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: previewCorsHeaders })
  }

  const apiKey = Deno.env.get('LOVABLE_API_KEY')
  const authHeader = req.headers.get('Authorization')

  if (!apiKey || authHeader !== `Bearer ${apiKey}`) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...previewCorsHeaders, 'Content-Type': 'application/json' },
    })
  }

  let type: string
  try {
    const body = await req.json()
    type = body.type
  } catch (error) {
    return new Response(JSON.stringify({ error: 'Invalid JSON in request body' }), {
      status: 400,
      headers: { ...previewCorsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const EmailTemplate = EMAIL_TEMPLATES[type]

  if (!EmailTemplate) {
    return new Response(JSON.stringify({ error: `Unknown email type: ${type}` }), {
      status: 400,
      headers: { ...previewCorsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const sampleData = SAMPLE_DATA[type] || {}
  const html = await renderAsync(React.createElement(EmailTemplate, sampleData))

  return new Response(html, {
    status: 200,
    headers: { ...previewCorsHeaders, 'Content-Type': 'text/html; charset=utf-8' },
  })
}

// The SDK handler owns verification, dispatch, and retry semantics; this file
// owns only the email decisions: subjects, templates, and per-type props.
const handler = createAuthEmailHandler({
  apiKey: Deno.env.get('LOVABLE_API_KEY')!,
  from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`,
  senderDomain: SENDER_DOMAIN,
  sendUrl: Deno.env.get('LOVABLE_SEND_URL'),
  emails: {
    signup: (data) => {
      const { lang, fromApp } = emailContext('signup', data.url)
      const appUrl = fromApp ? appConfirmUrl(data.url, 'signup', lang) : null
      if (fromApp) console.log('auth email app link', { actionType: 'signup', rewritten: !!appUrl })
      return {
        subject: SUBJECTS.signup[lang],
        element: React.createElement(SignupEmail, {
          siteName: SITE_NAME,
          siteUrl: SITE_URL,
          recipient: data.email,
          confirmationUrl: appUrl ?? data.url,
          token: data.token ?? undefined,
          lang,
          fromApp,
          opensApp: !!appUrl,
        }),
      }
    },
    invite: (data) => ({
      subject: SUBJECTS.invite[emailContext('invite', data.url).lang],
      element: React.createElement(InviteEmail, {
        siteName: SITE_NAME,
        siteUrl: SITE_URL,
        confirmationUrl: data.url,
      }),
    }),
    magiclink: (data) => ({
      subject: SUBJECTS.magiclink[emailContext('magiclink', data.url).lang],
      element: React.createElement(MagicLinkEmail, {
        siteName: SITE_NAME,
        confirmationUrl: data.url,
      }),
    }),
    recovery: (data) => {
      const { lang, fromApp } = emailContext('recovery', data.url)
      const appUrl = fromApp ? appConfirmUrl(data.url, 'recovery', lang) : null
      if (fromApp) console.log('auth email app link', { actionType: 'recovery', rewritten: !!appUrl })
      return {
        subject: SUBJECTS.recovery[lang],
        element: React.createElement(RecoveryEmail, {
          siteName: SITE_NAME,
          confirmationUrl: appUrl ?? data.url,
          token: data.token ?? undefined,
          lang,
          fromApp,
          opensApp: !!appUrl,
        }),
      }
    },
    email_change: (data) => ({
      subject: SUBJECTS.email_change[emailContext('email_change', data.url).lang],
      element: React.createElement(EmailChangeEmail, {
        siteName: SITE_NAME,
        email: data.email,
        newEmail: data.new_email ?? '',
        confirmationUrl: data.url,
      }),
    }),
    reauthentication: (data) => ({
      subject: SUBJECTS.reauthentication.it,
      element: React.createElement(ReauthenticationEmail, { token: data.token ?? '' }),
    }),
  },
})

Deno.serve(async (req) => {
  const url = new URL(req.url)

  // Handle CORS preflight for main endpoint
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  // Route to preview handler for /preview path
  if (url.pathname.endsWith('/preview')) {
    return handlePreview(req)
  }

  return handler(req)
})
