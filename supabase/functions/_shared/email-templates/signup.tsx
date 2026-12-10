/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'
import { LOGO_URL } from '../email-env.ts'

import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Img,
  Html,
  Link,
  Preview,
  Text,
} from 'npm:@react-email/components@0.0.22'

type Lang = 'it' | 'en'

interface SignupEmailProps {
  siteName: string
  siteUrl: string
  recipient: string
  confirmationUrl: string
  /** Email OTP. Supabase supplies it alongside the link; its length is a project setting (6–10). */
  token?: string
  lang?: Lang
  /** Sign-up started in the native app (redirect_to carries src=app). */
  fromApp?: boolean
  /** confirmationUrl is the app's /auth/confirm Universal Link, so a tap on the phone opens the app. */
  opensApp?: boolean
}

const COPY = {
  it: {
    preview: 'Conferma la tua email per Apnea Mate',
    heading: 'Conferma la tua email',
    thanks: 'Grazie per esserti registrato su',
    appCodeIntro: "Inserisci questo codice nell'app per confermare",
    webIntro: 'Conferma il tuo indirizzo email',
    webIntroAfter: 'con il bottone qui sotto:',
    button: 'Conferma Email',
    appButton: "Conferma nell'app",
    codeAlt: 'Oppure inserisci questo codice:',
    appCodeAlt: "Oppure inserisci questo codice nell'app:",
    expiry: "Il codice scade tra un'ora.",
    otherDevice: "Stai leggendo da un computer? Inserisci il codice nell'app sul telefono, oppure",
    otherDeviceLink: 'conferma dal browser',
    ignore: 'Se non hai creato un account, puoi ignorare questa email.',
  },
  en: {
    preview: 'Confirm your email for Apnea Mate',
    heading: 'Confirm your email',
    thanks: 'Thanks for signing up to',
    appCodeIntro: 'Enter this code in the app to confirm',
    webIntro: 'Confirm your email address',
    webIntroAfter: 'with the button below:',
    button: 'Confirm Email',
    appButton: 'Confirm in the app',
    codeAlt: 'Or enter this code:',
    appCodeAlt: 'Or enter this code in the app:',
    expiry: 'The code expires in one hour.',
    otherDevice: 'Reading this on a computer? Enter the code in the app on your phone, or',
    otherDeviceLink: 'confirm in the browser',
    ignore: "If you didn't create an account, you can ignore this email.",
  },
}

export const SignupEmail = ({
  siteName,
  siteUrl,
  recipient,
  confirmationUrl,
  token,
  lang = 'it',
  fromApp = false,
  opensApp = false,
}: SignupEmailProps) => {
  const c = COPY[lang] ?? COPY.it
  // From the app, Supabase's own link would open the browser, never the app, so
  // sign-up would finish in Safari while the app waits on its code screen: the
  // code leads and the link stays, small, for another device. When the hook
  // could swap in the app's Universal Link the button is safe to lead again.
  const codeOnly = fromApp && !!token && !opensApp

  return (
    <Html lang={lang} dir="ltr">
      <Head />
      <Preview>{c.preview}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Img src={LOGO_URL} alt="Apnea Mate" width="180" style={logo} />
          <Heading style={h1}>{c.heading}</Heading>
          <Text style={text}>
            {c.thanks}{' '}
            <Link href={siteUrl} style={link}>
              <strong>Apnea Mate</strong>
            </Link>
            !
          </Text>

          {codeOnly ? (
            <>
              <Text style={codeIntro}>
                {c.appCodeIntro}{' '}
                <Link href={`mailto:${recipient}`} style={link}>
                  {recipient}
                </Link>
                :
              </Text>
              <Text style={code}>{token}</Text>
              <Text style={codeHint}>{c.expiry}</Text>
              <Text style={small}>
                {c.otherDevice}{' '}
                <Link href={confirmationUrl} style={link}>
                  {c.otherDeviceLink}
                </Link>
                .
              </Text>
            </>
          ) : (
            <>
              <Text style={text}>
                {c.webIntro} (
                <Link href={`mailto:${recipient}`} style={link}>
                  {recipient}
                </Link>
                ) {c.webIntroAfter}
              </Text>
              <Button style={button} href={confirmationUrl}>
                {opensApp ? c.appButton : c.button}
              </Button>
              {token && (
                <>
                  <Text style={codeIntro}>{opensApp ? c.appCodeAlt : c.codeAlt}</Text>
                  <Text style={code}>{token}</Text>
                  <Text style={codeHint}>{c.expiry}</Text>
                </>
              )}
            </>
          )}

          <Text style={footer}>{c.ignore}</Text>
          <Text style={tagline}>Connect. Dive. Explore.</Text>
        </Container>
      </Body>
    </Html>
  )
}

export default SignupEmail

const main = { backgroundColor: '#ffffff', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }
const container = { padding: '40px 25px', maxWidth: '480px', margin: '0 auto' }
const logo = { width: '180px', height: 'auto', margin: '0 0 24px', display: 'block' as const }
const h1 = { fontSize: '24px', fontWeight: 'bold' as const, color: '#233a6b', margin: '0 0 20px' }
const text = { fontSize: '15px', color: '#374151', lineHeight: '1.6', margin: '0 0 20px' }
const link = { color: '#3f66e8', textDecoration: 'underline' }
const button = {
  backgroundColor: '#3f66e8',
  color: '#ffffff',
  fontSize: '15px',
  fontWeight: 'bold' as const,
  borderRadius: '18px',
  padding: '14px 28px',
  textDecoration: 'none',
  display: 'inline-block' as const,
}
const codeIntro = { fontSize: '14px', color: '#374151', margin: '28px 0 8px' }
const code = {
  fontSize: '30px',
  fontWeight: 'bold' as const,
  letterSpacing: '6px',
  color: '#233a6b',
  margin: '0 0 4px',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
}
const codeHint = { fontSize: '12px', color: '#9ca3af', margin: '0 0 20px' }
const small = { fontSize: '13px', color: '#6b7280', lineHeight: '1.5', margin: '0 0 20px' }
const footer = { fontSize: '13px', color: '#9ca3af', margin: '30px 0 0' }
const tagline = { fontSize: '12px', color: '#3fbdc8', margin: '20px 0 0', fontStyle: 'italic' as const }
