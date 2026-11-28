import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { GiftProtection } from '../shared/gifts'
import { GUEST_PHOTO_BATCH, GUEST_PHOTO_SOURCE_BYTES, GUEST_UPLOADS, GUEST_WITHDRAW,
  PHOTO_CONSENT_VERSION, type GuestPhotoResult } from '../shared/guestPhotos'
import { giftChallenge } from './gifts/challenge'
import { invitationFetch } from './rsvp/client'

const formats = ['image/jpeg','image/png','image/webp']
const messages: Record<string, string> = {
  invalid_image: 'Arquivo inválido ou dimensões incompatíveis.',
  image_too_large: 'O original excede 15 MB.',
  gallery_quota: 'Limite de 50 fotos do convite atingido.',
  rate_limited: 'Envio ocupado. Aguarde e tente novamente.',
  invitation_unavailable: 'Sessão ou lote indisponível.',
}
type Upload = { file: File; id: string; state: 'ready' | 'sending' | 'sent' | 'error'; error?: string; receipt?: string | null }

function LocalPhoto({ file, index }: { file: File; index: number }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const object = URL.createObjectURL(file)
    setUrl(object)
    return () => URL.revokeObjectURL(object)
  }, [file])
  return url && <img className="guest-photo-preview" alt={`Prévia local da foto ${index}`} src={url} />
}

export function GuestPhotoUpload() {
  const [files, setFiles] = useState<Upload[]>([])
  const [consent, agree] = useState(false)
  const [running, run] = useState(false)
  const [feedback, tell] = useState('')
  const [copied, copy] = useState('')
  const [batch, setBatch] = useState<string>()
  const [available, setAvailable] = useState(false)
  const widget = useRef<HTMLDivElement>(null)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    void invitationFetch(GUEST_UPLOADS + '/protection', { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setAvailable(response.ok) }).catch(() => undefined)
    return () => controller.abort()
  }, [])

  function select(input: FileList | null) {
    const chosen = Array.from(input ?? [])
    if (chosen.length > GUEST_PHOTO_BATCH) { tell('Selecione até 10 fotos por lote.'); return }
    setFiles(chosen.map(file => {
      const error = !file.size || file.size > GUEST_PHOTO_SOURCE_BYTES ? messages.image_too_large
        : !formats.includes(file.type) ? messages.invalid_image : undefined
      return { file, id: crypto.randomUUID(), state: error ? 'error' : 'ready', error }
    }))
    agree(false); setBatch(undefined); tell(''); copy('')
  }

  const isEligible = (row: Upload) => row.file.size > 0 && row.file.size <= GUEST_PHOTO_SOURCE_BYTES && formats.includes(row.file.type)
  const eligible = files.filter(isEligible)
  const done = eligible.filter(row => row.state === 'sent' || row.state === 'error').length
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending.current || !consent || !eligible.length || !widget.current) return
    const controller = new AbortController()
    pending.current = controller
    run(true); tell(''); copy('')
    const update = (id: string, state: Partial<Upload>) => setFiles(rows => rows.map(row => row.id === id ? { ...row, ...state } : row))
    try {
      const batchId = batch ?? crypto.randomUUID()
      const request = { signal: controller.signal }
      const protection = await invitationFetch(GUEST_UPLOADS + '/protection', request)
      if (!protection.ok) throw new Error()
      const challenge = await giftChallenge(await protection.json() as GiftProtection, widget.current, 'gallery_batch')
      const operations = eligible.map(row => row.id)
      setBatch(batchId)
      const created = await invitationFetch(GUEST_UPLOADS, { ...request, method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batchId, operations, consent: true, consentVersion: PHOTO_CONSENT_VERSION, challenge }) })
      if (!created.ok) throw new Error()
      for (const row of eligible) {
        if (controller.signal.aborted) return
        if (row.state === 'sent') continue
        update(row.id, { state: 'sending', error: undefined })
        try {
          const response = await invitationFetch(`${GUEST_UPLOADS}/${batchId}/${row.id}`, { ...request, method: 'PUT',
            headers: { 'Content-Type': row.file.type }, body: row.file })
          if (!response.ok) {
            const { error } = await response.json() as { error: string }
            update(row.id, { state: 'error', error: messages[error] ?? 'Falha no envio. Tente novamente.' })
          } else {
            const result = await response.json() as GuestPhotoResult
            update(row.id, { state: 'sent', receipt: result.receipt })
          }
        } catch { update(row.id, { state: 'error', error: 'Falha no envio. Tente novamente.' }) }
      }
    } catch { tell('Não foi possível iniciar ou retomar este lote. Confira seu convite e tente novamente.') }
    finally {
      pending.current = null
      if (!controller.signal.aborted) run(false)
    }
  }

  const receipts = files.flatMap((row, index) => row.state === 'sent' ? [{ position: index + 1, value: row.receipt }] : [])
  if (!available) return null
  return <section className="content-panel guest-photo-upload" aria-labelledby="send-photos-title">
    <h2 id="send-photos-title">Enviar fotos</h2>
    <p>JPEG, PNG ou WebP. Até 10 fotos por lote, 15 MB (15.000.000 bytes) por original e 50 fotos por convite.</p>
    <form className="gift-form" onSubmit={event => void submit(event)}>
      <label className="gift-field">Selecionar fotos<input type="file" accept={formats.join(',')} multiple disabled={running}
        onChange={event => { select(event.currentTarget.files); event.currentTarget.value = '' }} /></label>
      {files.length > 0 && <ol className="guest-photo-files">{files.map((row, index) => <li key={row.id}>
        {isEligible(row) && <LocalPhoto file={row.file} index={index + 1} />}
        <p>{row.file.name}</p>
        <p role="status">{row.state === 'sending' ? 'Enviando e validando…' : row.state === 'sent' ? 'Recebida e aguardando análise.'
          : row.error ?? 'Pronta para enviar.'}</p>
        {row.state === 'sending' && <progress aria-label={`Envio da foto ${index + 1}`} />}
        {!batch && !running && <button type="button" className="rsvp-button" onClick={() => {
          setFiles(rows => rows.filter(item => item.id !== row.id)); agree(false)
        }}>Remover foto {index + 1}</button>}
      </li>)}</ol>}
      <label><input type="checkbox" checked={consent} required disabled={running} onChange={event => agree(event.target.checked)} />{' '}
        Declaro que tenho autorização para compartilhar todas as fotos selecionadas, inclusive imagens de outras pessoas e de crianças, quando houver.
        As fotos serão analisadas pelos noivos e poderão ser exibidas aos convidados após aprovação. Posso solicitar a retirada pelo comprovante.</label>
      <div ref={widget} />
      <button type="submit" className="rsvp-button" disabled={!consent || running || !eligible.some(row => row.state !== 'sent')}>
        {batch ? 'Tentar novamente' : 'Enviar fotos'}</button>
      {batch && eligible.length > 0 && <p role="status">{done} de {eligible.length} fotos processadas neste lote.</p>}
      {feedback && <p role="alert">{feedback}</p>}
    </form>
    {receipts.length > 0 && <section aria-label="Comprovantes privados">
      <h3>Comprovantes privados</h3>
      <p>Guarde os comprovantes antes de sair. Use-os em Privacidade para solicitar a retirada.</p>
      {receipts.map(({ position, value }) => value ? <div className="gift-field" key={position}>
        <label>Comprovante da foto {position}<input readOnly value={value} onFocus={event => event.target.select()} /></label>
        <button type="button" className="rsvp-button" onClick={() => void navigator.clipboard?.writeText(value)
          .then(() => copy(`Comprovante da foto ${position} copiado.`), () => copy('Selecione e copie o comprovante manualmente.'))}>Copiar comprovante {position}</button>
      </div> : <p key={position}>Foto {position} já registrada. Use o comprovante da sessão de envio original.</p>)}
      {copied && <p role="status">{copied}</p>}
    </section>}
  </section>
}

export function GuestPhotoWithdrawal() {
  const [receipt, setReceipt] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, tell] = useState('')
  const widget = useRef<HTMLDivElement>(null)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !widget.current) return
    setBusy(true); tell('')
    try {
      const config = await fetch(GUEST_WITHDRAW + '/protection', { cache: 'no-store', credentials: 'omit', redirect: 'error' })
      if (!config.ok) throw new Error()
      const challenge = await giftChallenge(await config.json() as GiftProtection, widget.current, 'gallery_withdraw')
      const response = await fetch(GUEST_WITHDRAW, { method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error',
        referrerPolicy: 'origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ receipt: receipt.trim(), challenge }) })
      if (!response.ok) throw new Error()
      setReceipt(''); tell('Pedido processado. Se o comprovante correspondia a uma foto, sua autorização foi retirada.')
    } catch { tell('A retirada está indisponível. Guarde o comprovante para tentar novamente.') }
    finally { setBusy(false) }
  }
  return <details className="message-suggestions">
    <summary>Retirar autorização de uma foto</summary>
    <form className="gift-form" onSubmit={event => void submit(event)}>
      <p>Use o comprovante da fotografia. O canal de atendimento para terceiros ou pessoas sem comprovante será definido na revisão do aviso de privacidade.</p>
      <label className="gift-field">Comprovante privado da foto<input type="password" autoComplete="off" value={receipt}
        maxLength={64} required disabled={busy} onChange={event => setReceipt(event.target.value)} /></label>
      <div ref={widget} />
      <button className="rsvp-button" disabled={busy}>Solicitar retirada da foto</button>
    </form>
    {feedback && <p role="status">{feedback}</p>}
  </details>
}
