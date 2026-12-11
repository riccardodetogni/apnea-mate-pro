/// <reference types="npm:@types/react@18.3.23" />
import * as React from 'npm:react@18.3.1'

export interface TemplateEntry {
  component: React.ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  to?: string
  displayName?: string
  previewData?: Record<string, any>
}

import { template as waitlistConfirmation } from './waitlist-confirmation.tsx'
import { template as waitlistConfirmationEn } from './waitlist-confirmation-en.tsx'
import { template as launchAnnouncementIt } from './launch-announcement-it.tsx'
import { template as launchAnnouncementEn } from './launch-announcement-en.tsx'
import { template as sessionJoinRequest } from './session-join-request.tsx'
import { template as sessionRequestApproved } from './session-request-approved.tsx'
import { template as sessionRequestRejected } from './session-request-rejected.tsx'
import { template as certificationApproved } from './certification-approved.tsx'
import { template as certificationRejected } from './certification-rejected.tsx'
import { template as groupRequestReceived } from './group-request-received.tsx'
import { template as groupRequestApproved } from './group-request-approved.tsx'
import { template as groupRequestRejected } from './group-request-rejected.tsx'
import { template as courseJoinRequest } from './course-join-request.tsx'
import { template as courseRequestApproved } from './course-request-approved.tsx'
import { template as courseRequestRejected } from './course-request-rejected.tsx'
import { template as eventJoinRequest } from './event-join-request.tsx'
import { template as eventRequestApproved } from './event-request-approved.tsx'
import { template as eventRequestRejected } from './event-request-rejected.tsx'
import { template as chatUnreadMessages } from './chat-unread-messages.tsx'
import { template as SessionJoinRequestEn } from './session-join-request-en.tsx'
import { template as SessionRequestApprovedEn } from './session-request-approved-en.tsx'
import { template as SessionRequestRejectedEn } from './session-request-rejected-en.tsx'
import { template as CertificationApprovedEn } from './certification-approved-en.tsx'
import { template as CertificationRejectedEn } from './certification-rejected-en.tsx'
import { template as GroupRequestReceivedEn } from './group-request-received-en.tsx'
import { template as GroupRequestApprovedEn } from './group-request-approved-en.tsx'
import { template as GroupRequestRejectedEn } from './group-request-rejected-en.tsx'
import { template as CourseJoinRequestEn } from './course-join-request-en.tsx'
import { template as CourseRequestApprovedEn } from './course-request-approved-en.tsx'
import { template as CourseRequestRejectedEn } from './course-request-rejected-en.tsx'
import { template as EventJoinRequestEn } from './event-join-request-en.tsx'
import { template as EventRequestApprovedEn } from './event-request-approved-en.tsx'
import { template as EventRequestRejectedEn } from './event-request-rejected-en.tsx'
import { template as ChatUnreadMessagesEn } from './chat-unread-messages-en.tsx'
import { template as groupActivityPublished } from './group-activity-published.tsx'
import { template as GroupActivityPublishedEn } from './group-activity-published-en.tsx'
import { template as activityRescheduled } from './activity-rescheduled.tsx'
import { template as activityRescheduledEn } from './activity-rescheduled-en.tsx'
import { template as activityCancelled } from './activity-cancelled.tsx'
import { template as activityCancelledEn } from './activity-cancelled-en.tsx'

export const TEMPLATES: Record<string, TemplateEntry> = {
  'waitlist-confirmation': waitlistConfirmation,
  'waitlist-confirmation-it': waitlistConfirmation,
  'waitlist-confirmation-en': waitlistConfirmationEn,
  'launch-announcement-it': launchAnnouncementIt,
  'launch-announcement-en': launchAnnouncementEn,
  'session-join-request': sessionJoinRequest,
  'session-request-approved': sessionRequestApproved,
  'session-request-rejected': sessionRequestRejected,
  'certification-approved': certificationApproved,
  'certification-rejected': certificationRejected,
  'group-request-received': groupRequestReceived,
  'group-request-approved': groupRequestApproved,
  'group-request-rejected': groupRequestRejected,
  'course-join-request': courseJoinRequest,
  'course-request-approved': courseRequestApproved,
  'course-request-rejected': courseRequestRejected,
  'event-join-request': eventJoinRequest,
  'event-request-approved': eventRequestApproved,
  'event-request-rejected': eventRequestRejected,
  'chat-unread-messages': chatUnreadMessages,
  'session-join-request-en': SessionJoinRequestEn,
  'session-request-approved-en': SessionRequestApprovedEn,
  'session-request-rejected-en': SessionRequestRejectedEn,
  'certification-approved-en': CertificationApprovedEn,
  'certification-rejected-en': CertificationRejectedEn,
  'group-request-received-en': GroupRequestReceivedEn,
  'group-request-approved-en': GroupRequestApprovedEn,
  'group-request-rejected-en': GroupRequestRejectedEn,
  'course-join-request-en': CourseJoinRequestEn,
  'course-request-approved-en': CourseRequestApprovedEn,
  'course-request-rejected-en': CourseRequestRejectedEn,
  'event-join-request-en': EventJoinRequestEn,
  'event-request-approved-en': EventRequestApprovedEn,
  'event-request-rejected-en': EventRequestRejectedEn,
  'chat-unread-messages-en': ChatUnreadMessagesEn,
  'group-activity-published': groupActivityPublished,
  'group-activity-published-en': GroupActivityPublishedEn,
  'activity-rescheduled': activityRescheduled,
  'activity-rescheduled-en': activityRescheduledEn,
  'activity-cancelled': activityCancelled,
  'activity-cancelled-en': activityCancelledEn,
}
