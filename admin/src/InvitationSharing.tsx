import { useEffect, useRef, useState } from 'react'
import type { AdminInvitation, InvitationDispatch, InvitationShare, InviteChannel, Page } from '../../shared/admin'
import { InvitationArtwork } from '../../src/rsvp/InvitationArtwork'
import blueArtwork from '../../public/visual/invitation-blue.webp?url'
import orangeArtwork from '../../public/visual/invitation-orange.webp?url'
import { messageFor, request } from './api'
import { dateLabel, Dialog, pageSize, Pagination, QueryFeedback, useQuery } from './components'
import type { Run } from './forms'
import { emailInvite, invitationSubject, outlookInvite, whatsappInvite } from './invitation-delivery'
import './invitation-sharing.css'

const channels: Record<InviteChannel, { label: string; icon: string }> = {
  WHATSAPP: { label: 'WhatsApp', icon: '◉' },
  EMAIL: { label: 'E-mail', icon: '✉' },
  INSTAGRAM: { label: 'Instagram', icon: '◎' },
  FACEBOOK: { label: 'Facebook', icon: 'f' },
}
const inboxes = { INSTAGRAM: 'https://www.instagram.com/direct/inbox/', FACEBOOK: 'https://www.facebook.com/messages/' }
const channelOrder = ['WHATSAPP', 'EMAIL', 'INSTAGRAM', 'FACEBOOK'] as const

export const dispatchLabel = (invitation: AdminInvitation) => invitation.dispatchStatus === 'SENT' ? 'Enviado' : 'Não enviado'
export const canShare = (invitation: AdminInvitation) => invitation.state === 'ACTIVE' || invitation.state === 'FINALIZED'

export function DispatchHistory({ invitation, revision }: { invitation: AdminInvitation; revision: number }) {
  const [offset, setOffset] = useState(0)
  const result = useQuery<Page<InvitationDispatch>>(`/invitations/${invitation.id}/dispatches?limit=${pageSize}&offset=${offset}`, revision)
  return <section className="share-card">
    <h3>Histórico de envios</h3>
    <QueryFeedback {...result} />
    {result.data && (result.data.items.length ? <div className="share-history-table"><table>
      <thead><tr>{['Data e hora', 'Canal', 'Operador', 'Resultado'].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
      <tbody>{result.data.items.map(row => <tr key={row.id}>
        <td>{dateLabel(row.occurredAt, invitation.timeZone)}</td><td>{channels[row.channel].label}</td>
        <td>Administração · {row.actor.slice(0, 12)}</td><td><span className="share-badge">Enviado</span></td>
      </tr>)}</tbody>
    </table></div> : <p>Nenhum envio registrado.</p>)}
    {result.data && <Pagination offset={offset} hasMore={result.data.hasMore} move={setOffset} />}
    <p className="share-info">O status de envio é operacional. A presença continua sendo registrada pelo RSVP.</p>
  </section>
}

async function prepareArtwork(element: HTMLElement) {
  const flowers = Array.from(element.querySelectorAll('img'))
  await Promise.all(flowers.map(image => image.decode()))
  const canvas = document.createElement('canvas')
  canvas.width = 900
  canvas.height = 1280
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Imagem indisponível')
  const background = ctx.createRadialGradient(450, 400, 100, 450, 620, 750)
  background.addColorStop(0, '#fffdf9')
  background.addColorStop(1, '#eeece3')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, 900, 1280)
  ctx.strokeStyle = '#a5a595'
  ctx.lineWidth = 2
  ctx.strokeRect(40, 40, 820, 1200)
  flowers.forEach((image, index) => {
    const width = index === 0 ? 280 : 240
    ctx.drawImage(image, index === 0 ? 0 : 660, index === 0 ? 0 : 1040, width, width)
  })
  ctx.fillStyle = '#112e48'
  ctx.textAlign = 'center'
  const lines: { text: string; font: string; height: number }[] = []
  for (const node of element.querySelectorAll<HTMLElement>('.invitation-letterpress > :is(p,h2,.invitation-ceremony)')) {
    const font = node.matches('.invitation-couple') ? 'italic 72px Georgia'
      : node.matches('h2') ? 'italic 50px Georgia' : '32px Georgia'
    const height = node.matches('.invitation-couple') ? 99 : node.matches('h2') ? 70 : 48
    ctx.font = font
    for (const paragraph of node.innerText.trim().split('\n').filter(Boolean)) {
      let line = ''
      for (const word of paragraph.split(/\s+/)) {
        const combined = line ? line + ' ' + word : word
        if (line && ctx.measureText(combined).width > 680) { lines.push({ text: line, font, height }); line = word }
        else line = combined
      }
      if (line) lines.push({ text: line, font, height })
    }
    lines.push({ text: '', font, height: 18 })
  }
  let y = (1280 - lines.reduce((sum, line) => sum + line.height, 0)) / 2
  for (const line of lines) {
    y += line.height
    ctx.font = line.font
    ctx.fillText(line.text, 450, y, 715)
  }
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Imagem indisponível')
  return new File([blob], 'convite-luzia-e-marcio.png', { type: 'image/png' })
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function ShareControls({ value, run, close, sent }: { value: InvitationShare; run: Run; close: () => void; sent: () => void }) {
  const [channel, choose] = useState<InviteChannel>('WHATSAPP')
  const [personal, setPersonal] = useState('')
  const [notice, setNotice] = useState('')
  const [manual, setManual] = useState('')
  const [opened, setOpened] = useState(false)
  const [pending, setPending] = useState(false)
  const [artwork, setArtwork] = useState<File | null>()
  const preview = useRef<HTMLDivElement>(null)
  const operation = useRef(crypto.randomUUID())
  const credential = value.credentials!
  useEffect(() => {
    const element = preview.current
    if (!element) return
    let active = true
    void prepareArtwork(element).then(
      file => { if (active) setArtwork(file) },
      () => { if (active) setArtwork(null) },
    )
    return () => { active = false }
  }, [value])
  const deadline = value.deadline > Date.now()
    ? `Confirme sua presença na seção RSVP até ${dateLabel(value.deadline, value.invitation.timeZone)}.`
    : 'O prazo de RSVP terminou. Consulte sua resposta em Meu Convite.'
  const message = [
    personal.trim() || `Olá, ${value.invitation.groupName}! Aqui está o convite para o casamento de Luzia e Marcio.`,
    `Meu Convite: ${credential.link}`,
    `Código de acesso: ${credential.code}`,
    'Abra o link ou digite o código na página Meu Convite.',
    deadline,
  ].join('\n\n')
  async function copy(text: string, success: string) {
    try { await navigator.clipboard.writeText(text); setManual(''); setNotice(success) }
    catch { setManual(text); setNotice('Selecione e copie o conteúdo do campo abaixo.') }
  }
  const supportsFileSharing = !!artwork && typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' && navigator.canShare({ files: [artwork] })
  async function nativeShare() {
    if (!artwork) return
    try {
      await navigator.share({ title: invitationSubject, text: message, files: [artwork] })
      setOpened(true)
      setNotice('Confirme abaixo apenas se concluiu o envio pelo canal selecionado.')
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setManual(message)
        setNotice('O dispositivo não abriu o compartilhamento. Use a alternativa do canal para enviar.')
      }
    }
  }
  async function prepareEmail() {
    if (!artwork) return
    try {
      download(await outlookInvite(message, credential.link, artwork), 'convite-luzia-e-marcio.eml')
      setOpened(true)
      setNotice('Abra o rascunho baixado no Outlook e preencha o destinatário.')
    } catch { setNotice('Não foi possível preparar o rascunho. Abra o e-mail em texto ou tente novamente.') }
  }
  async function confirm() {
    setPending(true)
    const saved = await run(async () => {
      try {
        await request(`/invitations/${credential.id}/dispatches`, 'POST', {
          version: value.invitation.version, channel, operation: operation.current, confirmed: true,
        })
      } catch (error) { setNotice(messageFor(error)); throw error }
    }, 'Envio confirmado e registrado no histórico.')
    setPending(false)
    if (saved) sent()
  }
  return <>
    <div className="share-columns">
      <div className="share-preview" ref={preview}>
        <h3>Prévia do convite</h3>
        <InvitationArtwork groupName={value.invitation.groupName} details={value.details ?? undefined} artwork={[blueArtwork, orangeArtwork]} />
        <p>Envie o link junto da imagem para que o grupo possa abrir Meu Convite e acessar o RSVP.</p>
      </div>
      <div className="share-controls">
        <label className="field">Mensagem personalizada (opcional)
          <textarea rows={4} maxLength={800} value={personal} onChange={event => setPersonal(event.target.value)} />
        </label>
        <div className="share-info"><strong>Incluído automaticamente na mensagem</strong>
          <ul><li>Link exclusivo do grupo</li><li>Código de acesso</li><li>Instruções de acesso e RSVP</li></ul>
        </div>
        <details className="share-credentials"><summary>Ver link e código deste grupo</summary>
          <p>Código <strong>{credential.code}</strong></p>
          <label className="field">Link do convite<input readOnly value={credential.link} onFocus={event => event.currentTarget.select()} /></label>
        </details>
        <fieldset className="share-channels" disabled={pending}>
          <legend>Escolha o canal de envio</legend>
          {channelOrder.map(option => <button type="button" key={option} aria-pressed={channel === option} onClick={() => {
            if (option === channel) return
            choose(option); setOpened(false); setNotice(''); operation.current = crypto.randomUUID()
          }}><span aria-hidden="true">{channels[option].icon}</span>{channels[option].label}</button>)}
        </fieldset>
        <h3>Ações úteis</h3>
        <div className="share-actions">
          <button type="button" onClick={() => void copy(message, 'Mensagem copiada.')}>Copiar mensagem</button>
          <button type="button" onClick={() => void copy(credential.link, 'Link copiado.')}>Copiar link</button>
          <button type="button" disabled={!artwork} onClick={() => { if (artwork) download(artwork, artwork.name) }}>Baixar imagem</button>
          {supportsFileSharing && channel === 'WHATSAPP' && <button type="button" onClick={() => void nativeShare()}>Compartilhar imagem e mensagem</button>}
        </div>
        <p className="share-info">{channel === 'EMAIL'
          ? 'O rascunho para Outlook inclui o texto e a imagem no corpo. Se o seu Outlook abrir o arquivo em modo de leitura, use a alternativa em texto e insira a imagem.'
          : channel === 'WHATSAPP'
            ? 'Escolha o contato no WhatsApp com a mensagem já preenchida. Anexe a imagem baixada ou use o compartilhamento do dispositivo, quando disponível.'
            : supportsFileSharing
              ? 'Escolha o aplicativo no compartilhamento do dispositivo. Se necessário, abra uma conversa privada, cole a mensagem e anexe a imagem.'
              : 'Abra uma conversa privada, cole a mensagem e anexe a imagem baixada.'}</p>
        {artwork === null && <p role="alert">A imagem do convite está indisponível. Você ainda pode compartilhar o texto e o link.</p>}
        {notice && <p role="status">{notice}</p>}
        {manual && <label className="field">Conteúdo para copiar
          <textarea readOnly value={manual} rows={5} onFocus={event => event.currentTarget.select()} />
        </label>}
      </div>
    </div>
    <footer className="share-footer">
      <button type="button" onClick={close} disabled={pending}>Cancelar</button>
      {channel === 'WHATSAPP' && <a className="share-primary" href={whatsappInvite(message)} target="_blank" rel="noopener noreferrer"
        referrerPolicy="no-referrer" onClick={() => setOpened(true)}>Enviar pelo WhatsApp</a>}
      {channel === 'EMAIL' && <>
        <a className="share-primary" href={emailInvite(message)} onClick={() => setOpened(true)}>Abrir e-mail em texto</a>
        <button type="button" className="primary" disabled={!artwork || pending} onClick={() => void prepareEmail()}>Preparar rascunho para Outlook</button>
      </>}
      {(channel === 'INSTAGRAM' || channel === 'FACEBOOK') && <>
        <a className="share-primary" href={inboxes[channel]} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" onClick={() => {
          setOpened(true)
          void copy(message, 'Mensagem copiada. Cole-a na conversa privada e anexe a imagem.')
        }}>Abrir conversa para colar</a>
        {supportsFileSharing && <button type="button" className="primary" onClick={() => void nativeShare()}>Compartilhar imagem e mensagem</button>}
      </>}
      {opened && <button className="primary" type="button" disabled={pending}
        onClick={() => void confirm()}>Confirmar envio por {channels[channel].label}</button>}
    </footer>
  </>
}

export function InvitationSharing({ invitation, close, run, returnFocus }: {
  invitation: AdminInvitation; close: () => void; run: Run; returnFocus: HTMLElement
}) {
  const base = `/invitations/${invitation.id}`
  const [revision, refresh] = useState(0)
  const [rotate, setRotate] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [isResend, setResend] = useState(invitation.dispatchStatus === 'SENT')
  const result = useQuery<InvitationShare>(base + '/share', revision)
  const title = sent ? invitation.groupName : isResend ? 'Reenviar convite' : 'Enviar convite'
  return <Dialog title={title} close={close} busy={pending}
    returnFocus={returnFocus} className="share-dialog" initialFocus=".share-close">
    <button className="share-close" type="button" onClick={close} aria-label="Fechar compartilhamento" disabled={pending}>×</button>
    {sent ? <>
      <p className="share-info" role="status" tabIndex={-1} ref={element => { element?.focus() }}>Envio confirmado e registrado no histórico.</p>
      <div className="share-columns">
        <section className="share-card">
          <h3>Resumo do grupo</h3>
          <p>{invitation.groupName}</p>
          <p>{invitation.confirmed + invitation.pending + invitation.declined} participantes · {invitation.maxAdditionalGuests} vagas adicionais</p>
          <p><span className="share-badge">Enviado</span></p>
          <button className="primary" type="button" onClick={() => setSent(false)}>Reenviar convite</button>
        </section>
        <DispatchHistory invitation={invitation} revision={revision} />
      </div>
      <footer className="share-footer"><button type="button" onClick={close}>Fechar</button></footer>
    </> : <>
      <p>Compartilhe o convite de <strong>{invitation.groupName}</strong> pelos seus canais preferidos.</p>
      <QueryFeedback {...result} />
      {result.data && (result.data.credentials
      ? <ShareControls value={result.data} run={run} close={close} sent={() => { setSent(true); setResend(true) }} />
      : <section className="share-card">
        <h3>Convite anterior ao compartilhamento</h3>
        <p>Para recuperar o acesso pelo painel, gere outro link e código. As credenciais e sessões anteriores serão invalidadas.</p>
        {error && <p role="alert">{error}</p>}
        {rotate ? <div className="share-actions">
          <button type="button" disabled={pending} onClick={() => setRotate(false)}>Cancelar rotação</button>
          <button type="button" className="primary" disabled={pending} onClick={async () => {
            setPending(true); setError('')
            const version = result.data!.invitation.version
            const saved = await run(async () => {
              try { await request(base + '/rotate', 'POST', { version, expiresAt: null }) }
              catch (failure) { setError(messageFor(failure)); throw failure }
            }, 'Novo link e código gerados.')
            if (saved) { refresh(current => current + 1); setRotate(false) }
            setPending(false)
          }}>Confirmar rotação</button>
        </div> : <button className="primary" type="button" onClick={() => setRotate(true)}>Rotacionar link e código</button>}
      </section>)}
    </>}
  </Dialog>
}
