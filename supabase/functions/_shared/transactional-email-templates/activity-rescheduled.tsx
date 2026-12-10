/// <reference types="npm:@types/react@18.3.1" />
import * as React from 'npm:react@18.3.1'
import { Body, Button, Container, Head, Heading, Html, Img, Preview, Text } from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

import { SITE_URL, LOGO_URL as LOGO } from '../email-env.ts'

type Kind = 'session' | 'event' | 'course'
interface Props {
  recipientName?: string
  kind?: Kind
  activityId?: string
  title?: string
  newDate?: string
  previousDate?: string
  location?: string
}

const WORDS: Record<Kind, { noun: string; heading: string; cta: string; path: string }> = {
  session: { noun: 'La sessione', heading: 'La sessione è stata spostata 📅', cta: 'Vedi sessione', path: 'sessions' },
  event: { noun: "L'evento", heading: "L'evento è stato spostato 📅", cta: 'Vedi evento', path: 'events' },
  course: { noun: 'Il corso', heading: 'Il corso è stato spostato 📅', cta: 'Vedi corso', path: 'courses' },
}

const ActivityRescheduledEmail = ({ recipientName, kind = 'session', activityId, title, newDate, previousDate, location }: Props) => {
  const w = WORDS[kind] ?? WORDS.session
  return (
    <Html lang="it" dir="ltr">
      <Head />
      <Preview>{`${w.noun} "${title}" ha una nuova data`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Img src={LOGO} alt="Apnea Mate" width="180" style={logo} />
          <Heading style={h1}>{w.heading}</Heading>
          <Text style={text}>Ciao {recipientName || 'apneista'}!</Text>
          <Text style={text}>
            L'organizzatore ha cambiato data o luogo di un'attività a cui partecipi:
          </Text>
          <Container style={card}>
            <Text style={cardTitle}>{title}</Text>
            {newDate && <Text style={cardMeta}>📅 {newDate}</Text>}
            {previousDate && <Text style={cardOld}>Prima: {previousDate}</Text>}
            {location && <Text style={cardMeta}>📍 {location}</Text>}
          </Container>
          <Text style={text}>Se la nuova data non ti va bene, puoi annullare la partecipazione dalla pagina dell'attività.</Text>
          <Button style={button} href={`${SITE_URL}/${w.path}/${activityId}`}>{w.cta}</Button>
          <Text style={footer}>Buone immersioni 🌊<br/>— Il team di Apnea Mate</Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: ActivityRescheduledEmail,
  subject: (d: any) => `Nuova data per "${d.title}"`,
  displayName: 'Attività spostata',
  previewData: {
    recipientName: 'Luca', kind: 'session', activityId: 'abc', title: 'Uscita a Portofino',
    newDate: 'sabato 17 ottobre, 09:00', previousDate: 'sabato 10 ottobre, 09:00', location: 'Punta Chiappa',
  },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }
const container = { padding: '40px 25px', maxWidth: '480px', margin: '0 auto' }
const logo = { width: '180px', height: 'auto', margin: '0 0 24px', display: 'block' as const }
const h1 = { fontSize: '24px', fontWeight: 'bold' as const, color: '#233a6b', margin: '0 0 20px' }
const text = { fontSize: '15px', color: '#374151', lineHeight: '1.6', margin: '0 0 20px' }
const card = { background: '#eff6ff', borderRadius: '12px', padding: '16px', margin: '16px 0', borderLeft: '4px solid #3f66e8' }
const cardTitle = { fontSize: '17px', fontWeight: 'bold' as const, color: '#1e3a8a', margin: '0 0 8px' }
const cardMeta = { fontSize: '14px', color: '#64748b', margin: '0' }
const cardOld = { fontSize: '13px', color: '#94a3b8', margin: '4px 0 0', textDecoration: 'line-through' }
const button = { backgroundColor: '#3f66e8', color: '#ffffff', fontSize: '15px', fontWeight: 'bold' as const, borderRadius: '18px', padding: '14px 28px', textDecoration: 'none', display: 'inline-block' as const, margin: '8px 0 24px' }
const footer = { fontSize: '13px', color: '#64748b', margin: '24px 0 0' }
