import { MESSAGE_LIMIT, isMessageReceipt, type MessageInput } from '../../shared/messages'
import { tokenHash } from '../public/rsvp/security'
import { exactFields } from '../public/rsvp/validation'

export function messageText(input: unknown): string | undefined {
  if (typeof input !== 'string') return
  const text = input.trim().replace(/\r\n?/g, '\n').normalize('NFC')
  if (text && Array.from(text).length <= MESSAGE_LIMIT && !/[\p{Cc}\p{Cf}]/u.test(text.replaceAll('\n', ''))) return text
}

export function messageInput(value: unknown): MessageInput | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const fields = value as Record<string, unknown>
  const body = messageText(fields.body)
  if (body && exactFields(fields, ['body', 'consent', 'mode']) && typeof fields.consent === 'boolean'
    && (fields.mode === 'MANUAL' || fields.mode === 'AI_ASSISTED')) return { body, consent: fields.consent, mode: fields.mode }
}

export async function submissionIntent(receipt: unknown, message: unknown, required = false) {
  if (!isMessageReceipt(receipt)) return
  const input = message === null && !required ? null : messageInput(message)
  if (input === undefined) return
  return { receiptHash: await tokenHash(receipt), hash: await tokenHash(JSON.stringify(input)), input }
}

export type SubmissionIntent = NonNullable<Awaited<ReturnType<typeof submissionIntent>>>
