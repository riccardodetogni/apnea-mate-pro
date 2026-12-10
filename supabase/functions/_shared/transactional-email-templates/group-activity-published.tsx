/// <reference types="npm:@types/react@18.3.1" />
import * as React from 'npm:react@18.3.1'
import { Body, Button, Container, Head, Heading, Html, Img, Preview, Text } from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

import { SITE_URL, LOGO_URL as LOGO } from '../email-env.ts'

type Kind = 'session' | 'event' | 'course'
interface Item { title: string; date?: string; location?: string }
interface Props { recipientName?: string; groupName?: string; groupId?: string; kind?: Kind; count?: number; activityId?: string; items?: Item[]; moreCount?: number }

const WORDS: Record<Kind, { newOne: string; aNew: string; others: string; many: string; heading: string; headingMany: string; cta: string; path: string }> = {
  session: { newOne: 'Nuova sessione', aNew: 'una nuova sessione', others: 'altre', many: 'nuove sessioni', heading: 'Nuova sessione nel tuo gruppo 🌊', headingMany: 'Nuove sessioni nel tuo gruppo 🌊', cta: 'Vedi sessione', path: 'sessions' },
  event: { newOne: 'Nuovo evento', aNew: 'un nuovo evento', others: 'altri', many: 'nuovi eventi', heading: 'Nuovo evento nel tuo gruppo 🌊', headingMany: 'Nuovi eventi nel tuo gruppo 🌊', cta: 'Vedi evento', path: 'events' },
  course: { newOne: 'Nuovo corso', aNew: 'un nuovo corso', others: 'altri', many: 'nuovi corsi', heading: 'Nuovo corso nel tuo gruppo 🌊', headingMany: 'Nuovi corsi nel tuo gruppo 🌊', cta: 'Vedi corso', path: 'courses' },
}

const GroupActivityPublishedEmail = ({ recipientName, groupName, groupId, kind = 'session', count = 1, activityId, items = [], moreCount = 0 }: Props) => {
  const w = WORDS[kind] ?? WORDS.session
  const single = count <= 1 && !!activityId
  const href = single ? `${SITE_URL}/${w.path}/${activityId}` : `${SITE_URL}/groups/${groupId}`
  return (
    <Html lang="it" dir="ltr">
      <Head />
      <Preview>{single ? `${groupName} ha pubblicato ${w.aNew}` : `${groupName} ha pubblicato ${count} ${w.many}`}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Img src={LOGO} alt="Apnea Mate" width="180" style={logo} />
          <Heading style={h1}>{single ? w.heading : w.headingMany}</Heading>
          <Text style={text}>Ciao {recipientName || "freediver"}!</Text>
          <Text style={text}>
            Il gruppo <strong>{groupName}</strong> ha pubblicato {single ? w.aNew : `${count} ${w.many}`}:
          </Text>
          {items.map((item, i) => (
            <Container key={i} style={card}>
              <Text style={cardTitle}>{item.title}</Text>
              {item.location && <Text style={cardMeta}>📍 {item.location}</Text>}
              {item.date && <Text style={cardMeta}>📅 {item.date}</Text>}
            </Container>
          ))}
          {moreCount > 0 && <Text style={text}>…e {w.others} {moreCount}.</Text>}
          <Button style={button} href={href}>{single ? w.cta : 'Vedi nel gruppo'}</Button>
          <Text style={footer}>Buone immersioni 🌊<br/>— Il team Apnea Mate</Text>
          <Text style={small}>
            Ricevi questa email perché sei membro di {groupName}. Puoi disattivarla dal tuo profilo, alla voce «Email per nuove attività dei gruppi».
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: GroupActivityPublishedEmail,
  subject: (d: any) => {
    const w = WORDS[d.kind as Kind] ?? WORDS.session
    const first = d.items?.[0]?.title
    return (d.count ?? 1) > 1 || !first
      ? `${d.count ?? 1} ${w.many} in ${d.groupName}`
      : `${w.newOne} in ${d.groupName}: "${first}"`
  },
  displayName: "Group activity published",
  previewData: {
    recipientName: "Luca", groupName: "Apnea Club Genova", groupId: "grp", kind: "session", count: 1, activityId: "abc",
    items: [{ title: "Uscita in barca a Portofino", date: "sabato 10 ottobre, 09:00", location: "Punta Chiappa" }], moreCount: 0,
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
const button = { backgroundColor: '#3f66e8', color: '#ffffff', fontSize: '15px', fontWeight: 'bold' as const, borderRadius: '18px', padding: '14px 28px', textDecoration: 'none', display: 'inline-block' as const, margin: '8px 0 24px' }
const footer = { fontSize: '13px', color: '#64748b', margin: '24px 0 0' }
const small = { fontSize: '12px', color: '#94a3b8', lineHeight: '1.5', margin: '16px 0 0' }
