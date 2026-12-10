// Recipient language for emails. Source of truth: profiles.preferred_language.
export type EmailLang = 'it' | 'en'

export const normalizeLang = (v: unknown): EmailLang =>
  typeof v === 'string' && v.toLowerCase().startsWith('en') ? 'en' : 'it'

/** Generic fallback name for an unknown sender/requester. */
export const someFreediver = (lang: EmailLang) => (lang === 'en' ? 'A freediver' : 'Un freediver')

/** Looks up the language of a recipient by email (service-role client). Defaults to 'it'. */
export async function langForEmail(supabase: any, email: string): Promise<EmailLang> {
  try {
    const { data } = await supabase
      .from('profiles')
      .select('preferred_language')
      .ilike('email', email)
      .limit(1)
      .maybeSingle()
    return normalizeLang(data?.preferred_language)
  } catch {
    return 'it'
  }
}
