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
  session: { noun: 'session', heading: 'Your session has moved 📅', cta: 'View session', path: 'sessions' },
  event: { noun: 'event', heading: 'Your event has moved 📅', cta: 'View event', path: 'events' },
  course: { noun: 'course', heading: 'Your course has moved 📅', cta: 'View course', path: 'courses' },
}

const ActivityRescheduledEmailEn = ({ recipientName, kind = 'session', activityId, title, newDate, previousDate, location }: Props) => {
  const w = WORDS[kind] ?? WORDS.session
  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>{`The ${w.noun} "${title}" has a new date`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Img src={LOGO} alt="Apnea Mate" width="180" style={logo} />
          <Heading style={h1}>{w.heading}</Heading>
          <Text style={text}>Hi {recipientName || 'freediver'}!</Text>
          <Text style={text}>The organiser changed the date or place of something you're taking part in:</Text>
          <Container style={card}>
            <Text style={cardTitle}>{title}</Text>
            {newDate && <Text style={cardMeta}>📅 {newDate}</Text>}
            {previousDate && <Text style={cardOld}>Was: {previousDate}</Text>}
            {location && <Text style={cardMeta}>📍 {location}</Text>}
          </Container>
          <Text style={text}>If the new date doesn't work for you, you can cancel from the {w.noun} page.</Text>
          <Button style={button} href={`${SITE_URL}/${w.path}/${activityId}`}>{w.cta}</Button>
          <Text style={footer}>Happy diving 🌊<br/>— The Apnea Mate team</Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: ActivityRescheduledEmailEn,
  subject: (d: any) => `New date for "${d.title}"`,
  displayName: 'Activity rescheduled (EN)',
  previewData: {
    recipientName: 'Luca', kind: 'session', activityId: 'abc', title: 'Boat trip to Portofino',
    newDate: 'Saturday 17 October, 09:00', previousDate: 'Saturday 10 October, 09:00', location: 'Punta Chiappa',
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
