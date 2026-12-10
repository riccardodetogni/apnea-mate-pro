/// <reference types="npm:@types/react@18.3.1" />
import * as React from 'npm:react@18.3.1'
import { Body, Button, Container, Head, Heading, Html, Img, Preview, Text } from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

import { SITE_URL, LOGO_URL as LOGO, SUPPORT_EMAIL } from '../email-env.ts'

interface Props { recipientName?: string; eventTitle?: string; eventId?: string; eventDate?: string; eventLocation?: string }

const EventRequestApprovedEmail = ({ recipientName, eventTitle, eventId, eventDate, eventLocation }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Event participation confirmed!</Preview>
    <Body style={main}>
      <Container style={container}>
        <Img src={LOGO} alt="Apnea Mate" width="180" style={logo} />
        <Heading style={h1}>Participation confirmed! 🎉</Heading>
        <Text style={text}>Hi {recipientName || "freediver"}!</Text>
        <Text style={text}>Your event participation has been <strong>approved</strong>:</Text>
        <Container style={cardSuccess}>
          <Text style={cardTitle}>{eventTitle}</Text>
          {eventLocation && <Text style={cardMeta}>📍 {eventLocation}</Text>}
          {eventDate && <Text style={cardMeta}>📅 {eventDate}</Text>}
        </Container>
        <Text style={text}>See you there!</Text>
        <Button style={button} href={`${SITE_URL}/events/${eventId}`}>View event</Button>
        <Text style={footer}>Happy diving 🌊<br/>— The Apnea Mate team</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: EventRequestApprovedEmail,
  subject: (d: any) => `You're in for "${d.eventTitle || "the event"}"! 🎉`,
  displayName: "Event request approved (EN)",
  previewData: { recipientName: "Luca", eventTitle: "Stage Apnea Profonda", eventId: "abc", eventDate: "20-22 luglio 2026", eventLocation: "Dahab" },
} satisfies TemplateEntry

const main = { backgroundColor: '#ffffff', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' }
const container = { padding: '40px 25px', maxWidth: '480px', margin: '0 auto' }
const logo = { width: '180px', height: 'auto', margin: '0 0 24px', display: 'block' as const }
const h1 = { fontSize: '24px', fontWeight: 'bold' as const, color: '#233a6b', margin: '0 0 20px' }
const text = { fontSize: '15px', color: '#374151', lineHeight: '1.6', margin: '0 0 20px' }
const cardSuccess = { background: '#f0fdf4', borderRadius: '12px', padding: '16px', margin: '16px 0', borderLeft: '4px solid #16a34a' }
const cardTitle = { fontSize: '17px', fontWeight: 'bold' as const, color: '#1e3a8a', margin: '0 0 8px' }
const cardMeta = { fontSize: '14px', color: '#64748b', margin: '0' }
const button = { backgroundColor: '#3f66e8', color: '#ffffff', fontSize: '15px', fontWeight: 'bold' as const, borderRadius: '18px', padding: '14px 28px', textDecoration: 'none', display: 'inline-block' as const, margin: '8px 0 24px' }
const footer = { fontSize: '13px', color: '#64748b', margin: '24px 0 0' }