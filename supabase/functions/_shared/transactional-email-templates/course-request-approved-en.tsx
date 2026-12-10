/// <reference types="npm:@types/react@18.3.1" />
import * as React from 'npm:react@18.3.1'
import { Body, Button, Container, Head, Heading, Html, Img, Preview, Text } from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

import { SITE_URL, LOGO_URL as LOGO, SUPPORT_EMAIL } from '../email-env.ts'

interface Props { recipientName?: string; courseTitle?: string; courseId?: string; courseDate?: string; courseLocation?: string }

const CourseRequestApprovedEmail = ({ recipientName, courseTitle, courseId, courseDate, courseLocation }: Props) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Course enrolment approved!</Preview>
    <Body style={main}>
      <Container style={container}>
        <Img src={LOGO} alt="Apnea Mate" width="180" style={logo} />
        <Heading style={h1}>Enrolment approved! 🎉</Heading>
        <Text style={text}>Hi {recipientName || "freediver"}!</Text>
        <Text style={text}>Your course enrolment has been <strong>approved</strong>:</Text>
        <Container style={cardSuccess}>
          <Text style={cardTitle}>{courseTitle}</Text>
          {courseLocation && <Text style={cardMeta}>📍 {courseLocation}</Text>}
          {courseDate && <Text style={cardMeta}>📅 {courseDate}</Text>}
        </Container>
        <Text style={text}>See you in the water!</Text>
        <Button style={button} href={`${SITE_URL}/courses/${courseId}`}>View course</Button>
        <Text style={footer}>Happy diving 🌊<br/>— The Apnea Mate team</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: CourseRequestApprovedEmail,
  subject: (d: any) => `You're enrolled in "${d.courseTitle || "the course"}"! 🎉`,
  displayName: "Course request approved (EN)",
  previewData: { recipientName: "Luca", courseTitle: "Corso Apnea Outdoor Liv. 1", courseId: "abc", courseDate: "15-17 giugno 2026", courseLocation: "Y-40" },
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