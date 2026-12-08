export const invitationSubject = 'Convite de casamento Luzia e Marcio'
export const whatsappInvite = (message: string) => 'https://wa.me/?text=' + encodeURIComponent(message)
export const emailInvite = (message: string) =>
  `mailto:?subject=${encodeURIComponent(invitationSubject)}&body=${encodeURIComponent(message.replace(/\n/g, '\r\n'))}`

function encode(bytes: Uint8Array) {
  let binary = ''
  for (let index = 0; index < bytes.length; index += 8192) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192))
  }
  return btoa(binary).match(/.{1,76}/g)?.join('\r\n') ?? ''
}

const text = (value: string) => encode(new TextEncoder().encode(value))
const escape = (value: string) => value.replace(/[&<>"]/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]!)

export async function outlookInvite(message: string, link: string, image: File) {
  const id = crypto.randomUUID()
  const alternative = `alternative-${id}`
  const related = `related-${id}`
  const cid = `convite-${id}@luziaemarcio.com.br`
  const html = '<!doctype html><html lang="pt-BR"><body>' +
    message.split('\n\n').map(paragraph => paragraph === `Meu Convite: ${link}`
      ? `<p><a href="${escape(link)}">Abrir Meu Convite</a></p>`
      : `<p>${escape(paragraph).replace(/\n/g, '<br>')}</p>`).join('') +
    `<p><img src="cid:${cid}" alt="Convite de casamento de Luzia e Marcio" width="450" style="max-width:100%;height:auto"></p></body></html>`
  return new Blob([[
    'X-Unsent: 1', `Subject: ${invitationSubject}`, 'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${alternative}"`, '',
    `--${alternative}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    text(message), `--${alternative}`, `Content-Type: multipart/related; type="text/html"; boundary="${related}"`, '',
    `--${related}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', text(html),
    `--${related}`, 'Content-Type: image/png; name="convite.png"', `Content-ID: <${cid}>`,
    'Content-Disposition: inline; filename="convite.png"', 'Content-Transfer-Encoding: base64', '',
    encode(new Uint8Array(await image.arrayBuffer())), `--${related}--`, `--${alternative}--`, '',
  ].join('\r\n')], { type: 'message/rfc822' })
}
