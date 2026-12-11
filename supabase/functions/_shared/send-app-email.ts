// Shared app-email send path used by every feature edge function.
// Replaces the old send-transactional-email function: resolves the recipient
// language (caller `lang` wins, else profiles.preferred_language), swaps to a
// registered `<template>-en` variant for English recipients, sends through the
// managed helper, and records the outcome in email_send_log.
import { langForEmail, normalizeLang, type EmailLang } from './email-lang.ts'
import { TEMPLATES } from './transactional-email-templates/registry.ts'
import { sendTemplateEmail } from './transactional-email-templates/send-email.ts'

export interface AppEmailRequest {
  templateName: string
  recipientEmail: string
  idempotencyKey?: string
  templateData?: Record<string, any>
}

export type AppEmailResult = { success: true } | { success: false; reason: 'email_suppressed' }

// deno-lint-ignore no-explicit-any
export async function sendAppEmail(supabase: any, req: AppEmailRequest): Promise<AppEmailResult> {
  const { templateName, recipientEmail } = req
  const template = TEMPLATES[templateName]
  if (!template) {
    throw new Error(`Template '${templateName}' not found. Available: ${Object.keys(TEMPLATES).join(', ')}`)
  }
  const recipient = template.to || recipientEmail
  if (!recipient) throw new Error('recipientEmail is required')

  const templateData: Record<string, any> = { ...(req.templateData ?? {}) }
  const lang: EmailLang = templateData.lang
    ? normalizeLang(templateData.lang)
    : template.to ? 'it' : await langForEmail(supabase, recipient)
  templateData.lang = lang
  const activeName = lang === 'en' && TEMPLATES[`${templateName}-en`] ? `${templateName}-en` : templateName

  const log = async (row: Record<string, unknown>) => {
    const { error } = await supabase.from('email_send_log').insert({
      message_id: null,
      template_name: templateName,
      recipient_email: recipient,
      ...row,
    })
    if (error) console.error('email_send_log insert failed', { code: error.code, message: error.message })
  }

  // Prod's email account rejects transactional emails without an
  // unsubscribe_token (400 missing_unsubscribe). One token per address,
  // shared with the /unsubscribe page (handle-email-unsubscribe).
  const unsubscribe = await unsubscribeTokenFor(supabase, recipient)
  if (unsubscribe.used) {
    await log({ status: 'suppressed', error_message: 'recipient unsubscribed' })
    return { success: false, reason: 'email_suppressed' }
  }

  try {
    const result = await sendTemplateEmail(activeName, recipient, {
      templateData,
      idempotencyKey: req.idempotencyKey,
      unsubscribeToken: unsubscribe.token,
    })
    if (!result.sent) {
      await log({ status: 'suppressed' })
      return { success: false, reason: 'email_suppressed' }
    }
    await log({ status: 'sent' })
    return { success: true }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    await log({ status: 'failed', error_message: msg.slice(0, 1000) })
    throw error
  }
}

// Reuses the address's unsubscribe token or creates one. A lookup failure is
// logged and the send goes ahead without a token (the API then decides).
// deno-lint-ignore no-explicit-any
async function unsubscribeTokenFor(supabase: any, email: string): Promise<{ token?: string; used: boolean }> {
  const normalized = email.toLowerCase()
  const read = () =>
    supabase.from('email_unsubscribe_tokens').select('token, used_at').eq('email', normalized).maybeSingle()

  const { data: existing, error } = await read()
  if (error) {
    console.error('unsubscribe token lookup failed', { code: error.code, message: error.message })
    return { used: false }
  }
  if (existing) return { token: existing.token, used: !!existing.used_at }

  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  const { error: upsertError } = await supabase
    .from('email_unsubscribe_tokens')
    .upsert({ token, email: normalized }, { onConflict: 'email', ignoreDuplicates: true })
  if (upsertError) {
    console.error('unsubscribe token create failed', { code: upsertError.code, message: upsertError.message })
    return { used: false }
  }
  // A concurrent send may have won the upsert: read back the stored token.
  const { data: stored } = await read()
  return { token: stored?.token ?? token, used: !!stored?.used_at }
}
