import type {
  Email as DomainEmail,
  EmailAddress,
  EmailAttachment,
  EmailAttachmentPart,
  EmailSummary,
  Mailbox as DomainMailbox,
  MailboxType,
  SearchEmailFilter,
  SendEmailDto,
  DraftEmailDto,
  ThreadingHeaders,
} from '../../email/email.types.js';
import type {
  Email as JmapEmail,
  EmailBodyPart,
  EmailCreate as JmapEmailCreate,
  Mailbox as JmapMailbox,
  MailboxRole,
} from './jmap.types.js';
import { generateMessageId } from '../../email/threading.js';

const JMAP_ROLE_TO_MAILBOX_TYPE: Record<string, MailboxType> = {
  inbox: 'inbox',
  drafts: 'drafts',
  sent: 'sent',
  trash: 'trash',
  junk: 'spam',
  archive: 'archive',
};

const MAILBOX_TYPE_TO_JMAP_ROLE: Record<MailboxType, MailboxRole> = {
  inbox: 'inbox',
  drafts: 'drafts',
  sent: 'sent',
  trash: 'trash',
  spam: 'junk',
  archive: 'archive',
};

export function mapJmapRoleToMailboxType(
  role: MailboxRole | null,
): MailboxType | null {
  if (!role) return null;
  return JMAP_ROLE_TO_MAILBOX_TYPE[role] ?? null;
}

export function mapMailboxTypeToJmapRole(type: MailboxType): MailboxRole {
  return MAILBOX_TYPE_TO_JMAP_ROLE[type];
}

export function mapJmapMailbox(m: JmapMailbox): DomainMailbox {
  return {
    id: m.id,
    name: m.name,
    type: mapJmapRoleToMailboxType(m.role),
    parentId: m.parentId,
    totalEmails: m.totalEmails,
    unreadEmails: m.unreadEmails,
  };
}

const IMAGE_PLACEHOLDER = /\s*\[(?:image|cid):[^\]]*(?:\]|$)/gi;

function cleanPreview(preview?: string | null): string {
  return (preview ?? '').replace(IMAGE_PLACEHOLDER, '').trim();
}

export function mapJmapEmailToSummary(e: JmapEmail): EmailSummary {
  return {
    id: e.id,
    threadId: e.threadId,
    mailboxIds: Object.keys(e.mailboxIds),
    from: e.from ?? [],
    to: e.to ?? [],
    subject: e.subject ?? '',
    receivedAt: e.receivedAt,
    preview: cleanPreview(e.preview),
    isRead: !!e.keywords?.['$seen'],
    isFlagged: !!e.keywords?.['$flagged'],
    isDraft: !!e.keywords?.['$draft'],
    hasAttachment: !!e.hasAttachment,
    size: e.size,
  };
}

function mapJmapAttachments(parts?: EmailBodyPart[]): EmailAttachmentPart[] {
  if (!parts) return [];
  return parts
    .filter((p) => p.blobId)
    .map((p) => ({
      blobId: p.blobId!,
      name: p.name ?? '',
      type: p.type ?? 'application/octet-stream',
      size: p.size ?? 0,
      cid: p.cid ?? null,
    }));
}

export function mapJmapEmailToDetail(e: JmapEmail): DomainEmail {
  const summary = mapJmapEmailToSummary(e);

  let textBody: string | null = null;
  let htmlBody: string | null = null;

  if (e.bodyValues) {
    const textPartId = e.textBody?.[0]?.partId;
    if (textPartId && e.bodyValues[textPartId]) {
      textBody = e.bodyValues[textPartId].value;
    }

    const htmlPartId = e.htmlBody?.[0]?.partId;
    if (htmlPartId && e.bodyValues[htmlPartId]) {
      htmlBody = e.bodyValues[htmlPartId].value;
    }
  }

  return {
    ...summary,
    cc: e.cc ?? [],
    bcc: e.bcc ?? [],
    replyTo: e.replyTo ?? [],
    sentAt: e.sentAt ?? null,
    textBody,
    htmlBody,
    attachments: mapJmapAttachments(e.attachments),
  };
}

export function mapSearchFilterToJmap(
  filter: SearchEmailFilter,
): Record<string, unknown> {
  const { unread, text, from, to, after, before, hasAttachment } = filter;
  const conditions = {
    ...(text && { text: `${text.trim()}*` }),
    ...(from?.length && { from: from.join(' ') }),
    ...(to?.length && { to: to.join(' ') }),
    ...(after && { after }),
    ...(before && { before }),
    ...(hasAttachment !== undefined && { hasAttachment }),
  };
  if (unread !== true) {
    return conditions;
  }
  return {
    operator: 'AND',
    conditions: [
      { ...conditions, notKeyword: '$seen' },
      { notKeyword: '$draft' },
    ],
  };
}

function mapAttachmentsToJmap(attachments: EmailAttachment[]): EmailBodyPart[] {
  return attachments.map((a) => ({
    blobId: a.blobId,
    name: a.name,
    type: a.type,
    size: a.size,
    disposition: 'attachment',
  }));
}

/**
 * Attaches the RFC 5322 threading headers (`In-Reply-To` / `References`) that
 * make the receiving server group this message into the parent's conversation.
 * A no-op for brand-new emails (no `threading`), which must not reference any
 * prior message.
 */
function applyThreadingHeaders(
  email: JmapEmailCreate,
  threading?: ThreadingHeaders,
): void {
  if (!threading) return;
  email.inReplyTo = threading.messageId;
  email.references = threading.references;
}

function applyBodyParts(
  email: JmapEmailCreate,
  textBody?: string,
  htmlBody?: string,
): void {
  if (textBody) {
    email.textBody = [{ partId: 'text', type: 'text/plain' }];
    email.bodyValues = {
      text: {
        value: textBody,
        isEncodingProblem: false,
        isTruncated: false,
      },
    };
  }

  if (htmlBody) {
    email.htmlBody = [{ partId: 'html', type: 'text/html' }];
    email.bodyValues = {
      ...email.bodyValues,
      html: {
        value: htmlBody,
        isEncodingProblem: false,
        isTruncated: false,
      },
    };
  }
}

export function mapSendDtoToJmapCreate(
  dto: SendEmailDto,
  mailboxId: string,
  from: EmailAddress,
  threading?: ThreadingHeaders,
  messageId?: string,
): JmapEmailCreate {
  const messageIdToSend = messageId ?? generateMessageId(from.email);

  const email: JmapEmailCreate = {
    mailboxIds: { [mailboxId]: true },
    from: [from],
    to: dto.to,
    subject: dto.subject,
    keywords: { $seen: true },
    messageId: [messageIdToSend],
  };

  if (dto.cc) email.cc = dto.cc;
  if (dto.bcc) email.bcc = dto.bcc;
  if (dto.attachments?.length)
    email.attachments = mapAttachmentsToJmap(dto.attachments);
  applyThreadingHeaders(email, threading);
  applyBodyParts(email, dto.textBody, dto.htmlBody);

  return email;
}

export function mapDraftDtoToJmapCreate(
  dto: DraftEmailDto,
  mailboxId: string,
  from: EmailAddress,
): JmapEmailCreate {
  const email: JmapEmailCreate = {
    mailboxIds: { [mailboxId]: true },
    from: [from],
    keywords: { $draft: true, $seen: true },
  };

  if (dto.to) email.to = dto.to;
  if (dto.cc) email.cc = dto.cc;
  if (dto.bcc) email.bcc = dto.bcc;
  if (dto.subject) email.subject = dto.subject;
  if (dto.attachments?.length)
    email.attachments = mapAttachmentsToJmap(dto.attachments);
  applyBodyParts(email, dto.textBody, dto.htmlBody);

  return email;
}
