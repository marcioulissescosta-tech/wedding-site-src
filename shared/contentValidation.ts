import { contentLimits, type LodgingContent } from './siteContent'

export function text(value: unknown, maximum: number, multiline = false): string | undefined {
  if (typeof value !== 'string') return
  const clean = value.replace(/\r\n?/g, '\n').trim().normalize('NFC')
  if (Array.from(clean).length > maximum || /[<>\p{Cf}]|(?:https?:\/\/|\bwww\.|\/convite(?:[/?#]|$)|\b[A-Za-z0-9_-]{43}\b)/iu.test(clean)
    || /\p{Cc}/u.test(multiline ? clean.replaceAll('\n', '') : clean)) return
  return clean
}

type LodgingItem = LodgingContent['items'][number]
export type LodgingErrors = Partial<Record<keyof LodgingItem, string>>

function lodgingTextError(value: unknown, limit: number) {
  if (typeof value !== 'string' || !value.trim()) return 'Preencha este campo.'
  if (Array.from(value.replace(/\r\n?/g, '\n').trim().normalize('NFC')).length > limit) {
    return `Use até ${limit} caracteres.`
  }
  return 'Use texto simples, sem links, códigos de convite ou caracteres inválidos.'
}

function lodgingLink(value: unknown): { url: string } | { error: string } {
  if (typeof value !== 'string') return { error: 'Informe um link HTTPS ou deixe o campo vazio.' }
  const clean = value.trim()
  if (!clean) return { url: '' }
  if (clean.length > contentLimits.lodgingUrl) return { error: `Use até ${contentLimits.lodgingUrl} caracteres.` }
  if (!/^https:\/\//i.test(clean)) return { error: 'O link deve começar com https://.' }
  if (/[?#]/.test(clean)) return { error: 'Use um endereço sem parâmetros (?) ou fragmentos (#).' }
  const match = /^https:\/\/((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})(\/.*)?$/i.exec(clean)
  const hostname = match?.[1].toLowerCase() ?? ''
  const names = hostname.split('.')
  if (!hostname || hostname.length > 253 || names.some(name => name.startsWith('xn--'))
    || ['localhost','local','internal','test','invalid','example','onion'].some(suffix => hostname.endsWith('.' + suffix))) {
    return { error: 'Use um domínio externo válido, sem credenciais ou porta.' }
  }
  try {
    const path = decodeURIComponent(match?.[2] ?? '')
    if (!/[\\\s\p{Cc}\p{Cf}<>]/u.test(clean) && !/[\\%\p{Cc}\p{Cf}<>]/u.test(path)
      && !/\/convite(?:[/?#]|$)|\b[A-Za-z0-9_-]{43}\b/i.test(path)) {
      const url = new URL(clean).href
      if (url.length <= contentLimits.lodgingUrl) return { url }
    }
  } catch { /* Invalid percent-encoding. */ }
  return { error: 'Confira o caminho do link e remova caracteres inválidos ou códigos de convite.' }
}

export function validateLodgingItem(row: Partial<Record<keyof LodgingItem, unknown>>): {
  value?: LodgingItem; errors: LodgingErrors
} {
  const { kind } = row
  const validKind = kind === 'LODGING' || kind === 'TRANSPORT'
  const title = text(row.title, contentLimits.short)
  const body = text(row.body, contentLimits.body, true)
  const link = lodgingLink(row.url)
  if (validKind && title && body && 'url' in link) return { value: { kind, title, body, url: link.url }, errors: {} }
  const errors: LodgingErrors = {}
  if (!validKind) errors.kind = 'Selecione Hospedagem ou Transporte.'
  if (!title) errors.title = lodgingTextError(row.title, contentLimits.short)
  if (!body) errors.body = lodgingTextError(row.body, contentLimits.body)
  if ('error' in link) errors.url = link.error
  return { errors }
}
