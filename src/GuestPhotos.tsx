import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { GiftProtection } from '../shared/gifts'
import { GUEST_PHOTO_BATCH, GUEST_PHOTO_SOURCE_BYTES, GUEST_UPLOADS, GUEST_WITHDRAW,
  PHOTO_CONSENT_VERSION, type GuestPhotoResult } from '../shared/guestPhotos'
import { giftChallenge } from './gifts/challenge'
import { invitationFetch } from './rsvp/client'
import { SiteLink } from './SiteLayout'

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
  const [availability, setAvailability] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const widget = useRef<HTMLDivElement>(null)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    void invitationFetch(GUEST_UPLOADS + '/protection', { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setAvailability(response.ok ? 'ready' : 'unavailable') })
      .catch(() => { if (!controller.signal.aborted) setAvailability('unavailable') })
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
  const waiting = eligible.some(row => row.state !== 'sent')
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
  return <section className="photo-journey-card guest-photo-upload" aria-labelledby="send-photos-title">
    <h2 id="send-photos-title">Selecione suas fotos</h2>
    <p>Até 10 fotos por lote, JPEG/PNG/WebP, máximo de 15 MB por imagem e 50 fotos por convite.</p>
    {availability === 'loading' && <p role="status">Verificando disponibilidade de envio…</p>}
    {availability === 'unavailable' && <p role="alert">O envio está indisponível. Confira seu convite e tente novamente.</p>}
    {availability !== 'ready' && <SiteLink href="/galeria" className="photo-journey-button">Voltar à galeria</SiteLink>}
    {availability === 'ready' && <form className="photo-upload-form" onSubmit={event => void submit(event)}>
      <label className="photo-input-label" htmlFor="guest-photo-files">Fotos</label>
      <input className="photo-input" id="guest-photo-files" type="file" accept={formats.join(',')} multiple disabled={running}
        onChange={event => { select(event.currentTarget.files); event.currentTarget.value = '' }} />
      <div className="photo-selection">{files.length > 0 && <ol className="guest-photo-files">{files.map((row, index) => <li key={row.id}>
        {row.state !== 'sent' && isEligible(row) && <LocalPhoto file={row.file} index={index + 1} />}
        <p>{row.file.name}</p>
        <p role="status">{row.state === 'sending' ? 'Enviando e validando…' : row.state === 'sent' ? 'Recebida e aguardando análise.'
          : row.error ?? 'Pronta para enviar.'}</p>
        {row.state === 'sending' && <progress aria-label={`Envio da foto ${index + 1}`} />}
        {!batch && !running && <button type="button" className="rsvp-button" onClick={() => {
          setFiles(rows => rows.filter(item => item.id !== row.id)); agree(false)
        }}>Remover foto {index + 1}</button>}
      </li>)}</ol>}</div>
      <label className="photo-consent"><input type="checkbox" checked={consent} required disabled={running} onChange={event => agree(event.target.checked)} />
        <span>Declaro que tenho autorização para compartilhar todas as fotos selecionadas, inclusive imagens de outras pessoas e de crianças, quando houver.
        As fotos serão analisadas pelos noivos e poderão ser exibidas aos convidados após aprovação. Posso solicitar a retirada pelo comprovante.</span></label>
      <div ref={widget} />
      <div className="photo-journey-actions"><button type="submit" className="photo-journey-button photo-journey-primary photo-submit" disabled={!consent || running || !waiting}>
        {batch && waiting ? 'Tentar novamente' : 'Enviar fotos'}</button>
        <SiteLink href="/galeria" className="photo-journey-button">Voltar à galeria</SiteLink></div>
      {batch && eligible.length > 0 && <p role="status">{done} de {eligible.length} fotos processadas neste lote.</p>}
      {feedback && <p role="alert">{feedback}</p>}
    </form>}
    {receipts.length > 0 && <section aria-label="Comprovantes privados">
      {!running && <p className="photo-journey-notice" role="status"><strong>Envio recebido.</strong> As fotos enviadas aguardam moderação.</p>}
      <h3>Comprovantes privados</h3>
      <p>Guarde os comprovantes antes de sair. Use-os em Privacidade para solicitar a retirada.</p>
      {receipts.map(({ position, value }) => value ? <div className="photo-receipt" key={position}>
        <label>Comprovante da foto {position}<input readOnly value={value} onFocus={event => event.target.select()} /></label>
        <button type="button" className="photo-journey-button" onClick={() => void navigator.clipboard?.writeText(value)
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
  return <section className="photo-journey-card" aria-labelledby="retirar-autorizacao-foto">
    <h2 id="retirar-autorizacao-foto">Retirar autorização de uma foto</h2>
    <p>Use o comprovante da fotografia. A retirada pode ser solicitada sem convite válido.</p>
    <form onSubmit={event => void submit(event)} aria-busy={busy}>
      <label className="photo-input-label" htmlFor="photo-withdraw-receipt">Comprovante privado da foto</label>
      <input className="photo-input" id="photo-withdraw-receipt" type="password" autoComplete="off" placeholder="Cole o comprovante privado"
        value={receipt} maxLength={64} required disabled={busy} onChange={event => setReceipt(event.target.value)} />
      <div ref={widget} />
      <div className="photo-journey-actions">
        <button className="photo-journey-button photo-journey-primary" disabled={busy}>Solicitar retirada da foto</button>
      </div>
    </form>
    <p className="privacy-feedback" role="status">{busy ? 'Processando a retirada…' : feedback}</p>
  </section>
}
