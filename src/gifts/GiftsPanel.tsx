import { useEffect, useRef, useState, type FormEvent } from 'react'
import QRCode from 'qrcode'
import { GIFTS_API, INVITED_GIFTS_API, type Gift, type GiftDetail, type GiftProtection, type PixPublic, type Sender } from '../../shared/gifts'
import type { MessageInput } from '../../shared/messages'
import { invitationContext, invitationFetch } from '../rsvp/client'
import { giftChallenge } from './challenge'
import { fetchGift } from './client'
import { MessageComposer } from './Messages'
import './editorial.css'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const messages: Record<string, string> = {
  invitation_unavailable: 'Seu convite está indisponível para este presente. Acesse novamente com o link ou o código do convite.',
  invalid_input: 'Confira o nome ou a pessoa selecionada e tente novamente.',
  challenge_denied: 'Não foi possível validar a proteção contra abuso. Tente novamente.',
  protection_unavailable: 'O registro de contribuições está temporariamente indisponível.',
  rate_limited: 'Muitas tentativas. Aguarde um minuto e tente novamente.',
  declaration_unavailable: 'A declaração não pôde ser registrada. Confira se o presente segue disponível.',
}

function errorMessage(error: unknown) {
  const code = error instanceof Error ? error.message : ''
  return Object.hasOwn(messages, code) ? messages[code] : 'Não foi possível concluir a solicitação. Tente novamente.'
}

function CopyValue({ id, label, value }: { id: string; label: string; value: string }) {
  const input = useRef<HTMLTextAreaElement>(null)
  const [message, setMessage] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setMessage('Copiado.')
    } catch {
      input.current?.focus()
      input.current?.select()
      setMessage('Cópia automática indisponível. Use a seleção para copiar manualmente.')
    }
  }
  return <div className="gift-field">
    <label htmlFor={id}>{label}</label><textarea ref={input} id={id} value={value} readOnly rows={3} spellCheck={false} />
    <button type="button" className="rsvp-button" onClick={() => void copy()}>Copiar {label}</button>
    {message && <p role="status">{message}</p>}
  </div>
}

function PixInstructions({ pix }: { pix: PixPublic | null }) {
  const code = useRef<HTMLCanvasElement>(null)
  const [qrFailed, setQrFailed] = useState(false)
  const payload = pix?.copyCode
  useEffect(() => {
    if (!payload || !code.current) return
    void QRCode.toCanvas(code.current, payload, { width: 240, margin: 4, errorCorrectionLevel: 'M' }).catch(() => setQrFailed(true))
  }, [payload])
  if (!pix) return <section className="gift-payment"><h3>Pix indisponível para este presente</h3></section>
  const simulation = pix.kind === 'SIMULATION'
  return <section className="gift-payment" aria-labelledby="gift-pix-instructions">
    <h3 id="gift-pix-instructions">{simulation ? 'Simulação de Pix' : 'Instruções de Pix'}</h3>
    {simulation && <p><strong>SIMULAÇÃO — NÃO REALIZAR PAGAMENTO</strong></p>}
    <p>Recebedor cadastrado {pix.receiver} · {currency.format(pix.cents / 100)}</p>
    {simulation ? <p>O QR contém apenas texto de demonstração.</p>
      : <p>Confira o recebedor e o valor no aplicativo bancário antes de autorizar a transferência.</p>}
    <canvas ref={code} role="img" aria-label={simulation ? 'QR de simulação' : 'QR Code Pix'} hidden={qrFailed} className="gift-qr" />
    {qrFailed && <p>Use o texto abaixo para copiar o conteúdo.</p>}
    <CopyValue id="pix-copy" label={simulation ? 'Texto da simulação' : 'Pix Copia e Cola'} value={pix.copyCode} />
  </section>
}

function Declaration({ giftId, protection, onClose }: { giftId: string; protection: GiftProtection; onClose: () => void }) {
  const context = invitationContext()
  const [mode, setMode] = useState<'invited' | 'free'>(context ? 'invited' : 'free')
  const [people, setPeople] = useState<Sender[]>()
  const [guestId, selectGuest] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<{ message: boolean; receipt: string }>()
  const [adding, setAdding] = useState(false)
  const [generating, setGenerating] = useState(false)
  const emptyMessage: MessageInput = { body: '', consent: false, mode: 'MANUAL' }
  const [message, setMessage] = useState<MessageInput>(emptyMessage)
  const pending = useRef(false)
  const operation = useRef<{ sender: string; id: string; receipt: string } | undefined>(undefined)
  const captcha = useRef<HTMLDivElement>(null)

  async function run(action: () => Promise<void>) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try { await action() } catch (failure) { setError(errorMessage(failure)) }
    finally { pending.current = false; setBusy(false) }
  }

  async function loadPeople() {
    await run(async () => {
      const challenge = await giftChallenge(protection, captcha.current!, 'gift_sender')
      const result = await fetchGift<{ senders: Sender[] }>(`${INVITED_GIFTS_API}/${giftId}/senders`, { challenge })
      setPeople(result.senders)
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await run(async () => {
      const sender = mode === 'invited' ? guestId : name.trim()
      if (!sender) throw new Error('invalid_input')
      const selection = `${mode}:${sender}`
      if (operation.current?.sender !== selection) {
        const receipt = Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, '0')).join('')
        operation.current = { sender: selection, id: crypto.randomUUID(), receipt }
      }
      const attachment = saved && adding
      const finalMessage = message.body.trim() ? message : null
      if (attachment && !finalMessage) throw new Error('invalid_input')
      const challenge = await giftChallenge(protection, captcha.current!, 'gift_submit')
      const { id, receipt } = operation.current
      const body = { ...(mode === 'invited' ? { guestId } : attachment ? {} : { name: sender }),
        operationId: id, receipt, message: finalMessage, challenge }
      const prefix = mode === 'invited' ? INVITED_GIFTS_API : GIFTS_API
      const result = await fetchGift<{ messageSaved?: boolean }>(
        `${prefix}/${giftId}/${attachment ? 'message' : 'contributions'}`, body)
      setSaved({ message: Boolean(result.messageSaved), receipt: finalMessage?.consent ? receipt : '' })
      setAdding(false)
    })
  }

  return <section className="gift-declaration" aria-labelledby="gift-declare">
    <h3 id="gift-declare">Recado para os Noivos</h3>
    <p>Identifique-se para registrar sua declaração de presente e, se quiser, deixe uma mensagem de votos. A declaração não confirma o recebimento do Pix.</p>
    {protection.mode === 'disabled' && <p role="status">O registro de contribuições está temporariamente indisponível.</p>}
    {error && <p role="alert" className="rsvp-message">{error}</p>}
    {saved && !adding ? <>
      <p role="status"><strong>{saved.message ? 'Declaração e mensagem registradas.' : 'Declaração registrada.'}</strong> O recebimento do Pix não foi confirmado.</p>
      {saved.receipt && <>
        <p>Copie e guarde o comprovante em local privado antes de sair desta tela. Use-o para <a href="/privacidade#retirar-autorizacao">retirar a autorização no mural</a>.</p>
        <CopyValue id="gift-receipt" label="comprovante privado" value={saved.receipt} />
      </>}
      {!saved.message && <button className="rsvp-button" onClick={() => setAdding(true)}>Adicionar mensagem a esta declaração</button>}
      <button className="rsvp-button" onClick={() => {
        operation.current = undefined
        setSaved(undefined); setName(''); selectGuest(''); setMessage(emptyMessage)
      }}>Registrar outra declaração</button>
    </> : saved ? <form onSubmit={event => void submit(event)}>
      <fieldset disabled={busy || protection.mode === 'disabled'} className="gift-form">
        <legend>Mensagem para a declaração registrada</legend>
        <MessageComposer value={message} onChange={setMessage} giftId={giftId} protection={protection} setGenerating={setGenerating} />
        <button className="rsvp-button" disabled={generating || !message.body.trim()}>Enviar mensagem para esta declaração</button>
        <button className="rsvp-button" type="button" disabled={generating} onClick={() => { setAdding(false); setError('') }}>Voltar à declaração</button>
      </fieldset>
    </form> : <form onSubmit={event => void submit(event)}>
      <fieldset disabled={busy || protection.mode === 'disabled'} className="gift-form">
        <legend>Identificação do remetente</legend>
        {context && <label className="gift-choice"><input type="radio" name="sender-mode" checked={mode === 'invited'}
          onChange={() => { setMode('invited'); setError('') }} /> Usar meu convite</label>}
        <label className="gift-choice"><input type="radio" name="sender-mode" checked={mode === 'free'}
          onChange={() => { setMode('free'); setError(''); setPeople(undefined); selectGuest('') }} /> Informar meu nome</label>
        {mode === 'invited' && !people && <button className="rsvp-button" type="button" onClick={() => void loadPeople()}>Carregar participantes do meu grupo</button>}
        {mode === 'invited' && people?.length === 0 && <p>O grupo não tem participantes identificados para selecionar.</p>}
        {mode === 'invited' && !!people?.length && <div className="gift-field"><label htmlFor="gift-sender">Remetente do grupo</label>
          <select id="gift-sender" value={guestId} onChange={event => selectGuest(event.target.value)} required>
            <option value="">Selecione uma pessoa</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select></div>}
        {mode === 'free' && <div className="gift-field"><label htmlFor="gift-name">Seu nome</label>
          <input id="gift-name" value={name} maxLength={120} required onChange={event => setName(event.target.value)} /></div>}
        {(mode === 'free' || !!people?.length) && <>
          <MessageComposer value={message} onChange={setMessage} giftId={giftId} protection={protection} setGenerating={setGenerating} />
        </>}
        <div className="gift-dialog-actions">
          <button className="photo-journey-button" type="button" onClick={onClose}>Cancelar</button>
          {(mode === 'free' || !!people?.length) && <button className="rsvp-button" disabled={generating}>Registrar declaração</button>}
        </div>
      </fieldset>
    </form>}
    <div ref={captcha} />
    {busy && <p role="status">Aguarde a validação…</p>}
  </section>
}

function GiftPhoto({ id, alt }: { id: string; alt: string }) {
  const [source, setSource] = useState('')
  useEffect(() => {
    const request = new AbortController()
    let objectUrl = ''
    void invitationFetch(`${GIFTS_API}/media/${id}`, { signal: request.signal }).then(async response => {
      if (!response.ok) return
      const image = await response.blob()
      if (request.signal.aborted) return
      objectUrl = URL.createObjectURL(image)
      setSource(objectUrl)
    }).catch(() => undefined)
    return () => { request.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [id])
  return source && <img className="gift-photo" src={source} alt={alt} />
}

function GiftImage({ gift }: { gift: Gift }) {
  return <div className="gift-image">
    {gift.mediaId ? <GiftPhoto key={gift.mediaId} id={gift.mediaId} alt={gift.alt ?? ''} /> : <span aria-hidden="true">🎁</span>}
  </div>
}

function GiftCatalog() {
  const [items, setItems] = useState<Gift[]>()
  const [more, setMore] = useState(false)
  const [selected, select] = useState<Gift>()
  const [detail, setDetail] = useState<GiftDetail>()
  const [offset, setOffset] = useState(0)
  const [error, setError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [protection, setProtection] = useState<GiftProtection>({ mode: 'disabled' })
  const dialog = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    let active = true
    void fetchGift<{ items: Gift[]; hasMore: boolean }>(`${GIFTS_API}/catalog?offset=${offset}`).then(result => {
      if (active) { setItems(result.items); setMore(result.hasMore) }
    }, failure => { if (active) setError(errorMessage(failure)) })
    return () => { active = false }
  }, [offset])
  useEffect(() => {
    let active = true
    if (selected) {
      dialog.current?.showModal()
      void fetchGift<GiftDetail>(`${GIFTS_API}/${selected.id}`).then(gift => { if (active) setDetail(gift) }, failure => { if (active) setDetailError(errorMessage(failure)) })
      void fetchGift<GiftProtection>(`${GIFTS_API}/protection`).then(config => { if (active) setProtection(config) }, () => undefined)
    }
    return () => { active = false }
  }, [selected])
  function closeDetail() {
    dialog.current?.close()
  }

  return <div className="editorial-gifts">
    {error && <p role="alert">{error}</p>}
    {!items && !error && <p role="status">Carregando catálogo…</p>}
    {items?.length === 0 && <section className="content-panel"><h2>Em preparação</h2><p>Ainda não há presentes publicados.</p></section>}
    {items && items.length > 0 && <ul className="gift-grid">{items.map(gift => <li className="gift-card" key={gift.id}>
      <GiftImage gift={gift} />
      <h2>{gift.title}</h2><p>Valor simbólico: {currency.format(gift.suggestedCents / 100)}</p>
      <button className="photo-journey-button photo-journey-primary" onClick={event => {
        trigger.current = event.currentTarget
        setDetailError('')
        setDetail(undefined)
        setProtection({ mode: 'disabled' })
        select(gift)
      }} aria-label={`Ver presente ${gift.title}`} aria-haspopup="dialog">Ver presente</button>
    </li>)}</ul>}
    {(offset > 0 || more) && <div className="gift-pagination">
      <button className="rsvp-button" disabled={!offset} onClick={() => { setItems(undefined); setError(''); setOffset(offset - 24) }}>Anterior</button>
      <button className="rsvp-button" disabled={!more || offset + 24 > 10000} onClick={() => { setItems(undefined); setError(''); setOffset(offset + 24) }}>Próxima</button>
    </div>}
    {items && items.length > 0 && <p className="gift-catalog-notice">Registrar um recado ou uma contribuição não confirma pagamento Pix. Os dados reais de pagamento deverão ser apresentados e conferidos no aplicativo bancário.</p>}
    {selected && <dialog className="gift-dialog" ref={dialog} aria-labelledby="gift-detail-title" onClose={() => {
      select(undefined)
      trigger.current?.focus({ preventScroll: true })
    }}>
      <header className="gift-dialog-head">
        <h2 id="gift-detail-title">{detail?.title ?? selected.title}</h2>
        <button className="gift-dialog-close" type="button" autoFocus onClick={closeDetail} aria-label="Fechar">×</button>
      </header>
      {detailError && <p role="alert">{detailError}</p>}
      {!detail && !detailError && <p role="status">Carregando presente…</p>}
      {detail && <>
        <GiftImage gift={detail} />
        <p><strong>Valor simbólico:</strong> {currency.format(detail.suggestedCents / 100)}</p>
        <p>{detail.description}</p>
        <PixInstructions key={detail.id} pix={detail.pix} />
        <Declaration key={detail.id} giftId={detail.id} protection={protection} onClose={closeDetail} />
      </>}
    </dialog>}
  </div>
}

export function GiftsPanel() {
  return <GiftCatalog />
}
