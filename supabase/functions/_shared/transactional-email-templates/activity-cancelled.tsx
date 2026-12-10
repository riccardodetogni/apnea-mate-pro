/// <reference types="npm:@types/react@18.3.1" />
import * as React from 'npm:react@18.3.1'
import { Body, Button, Container, Head, Heading, Html, Img, Preview, Text } from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

import { SITE_URL, LOGO_URL as LOGO } from '../email-env.ts'

type Kind = 'session' | 'event' | 'course'
interface Props {
  recipientName?: string
  kind?: Kind
  title?: string
  date?: string
  location?: string
  /** The activity was cancelled because its group was deleted. */
  groupDeleted?: boolean
}

const WORDS: Record<Kind, { noun: string; heading: string }> = {
  session: { noun: 'La sessione', heading: 'Sessione annullata' },
  event: { noun: "L'evento", heading: 'Evento annullato' },
  course: { noun: 'Il corso', heading: 'Corso annullato' },
}

const ActivityCancelledEmail = ({ recipientName, kind = 'session', title, date, location, groupDeleted }: Props) => {
  const w = WORDS[kind] ?? WORDS.session
  return (
    <Html lang="it" dir="ltr">
      <Head />
      <Preview>{`${w.noun} "${title}" è stata annullata`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Img src={LOGO} alt="Apnea Mate" width="180" style={logo} />
          <Heading style={h1}>{w.heading}</Heading>
          <Text style={text}>Ciao {recipientName || 'apneista'}!</Text>
          <Text style={text}>
            {groupDeleted
              ? "Il gruppo che organizzava questa attività è stato eliminato, quindi l'attività è stata annullata:"
              : "L'organizzatore ha annullato un'attività a cui partecipavi:"}
          </Text>
          <Container style={card}>
            <Text style={cardTitle}>{title}</Text>
            {date && <Text style={cardMeta}>📅 {date}</Text>}
            {location && <Text style={cardMeta}>📍 {location}</Text>}
          </Container>
          <Text style={text}>Non devi fare nulla. Se vuoi, trovi altre uscite nella community.</Text>
          <Button style={button} href={`${SITE_URL}/community`}>Trova altre attività</Button>
          <Text style={footer}>Buone immersioni 🌊<br/>— Il team di Apnea Mate</Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: ActivityCancelledEmail,
  subject: (d: any) => `Annullata: "${d.title}"`,
  displayName: 'Attività annullata',
  previewData: {
    recipientName: 'Luca', kind: 'session', title: 'Uscita a Portofino',
    date: 'sabato 17 ottobre, 09:00', location: 'Punta Chiappa', groupDeleted: false,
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
