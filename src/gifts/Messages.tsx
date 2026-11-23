import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { GiftProtection } from '../../shared/gifts'
import { GIFTS_API } from '../../shared/gifts'
import { GIFT_AI_API, MESSAGE_LIMIT, MURAL_API, REVOKE_API, isMessageReceipt, messageTones, type MessageInput, type MessageTone, type MuralEntry } from '../../shared/messages'
import { giftChallenge } from './challenge'
import { fetchGift } from './client'

const fallback = 'Que esta nova etapa seja cheia de carinho, companheirismo e momentos felizes.'

export function MessageComposer({ value, onChange, giftId, protection, setGenerating }: {
  value: MessageInput; onChange: (value: MessageInput) => void; giftId: string; protection: GiftProtection; setGenerating: (value: boolean) => void
}) {
  const [tone, setTone] = useState<MessageTone>('romantico')
  const [suggestion, setSuggestion] = useState('')
  const [feedback, setFeedback] = useState('')
  const [loading, setLoading] = useState(false)
  const widget = useRef<HTMLDivElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)

  function useText(body: string, mode: MessageInput['mode']) {
    onChange({ ...value, body, mode })
    setSuggestion('')
    textarea.current?.focus()
  }

  async function generate() {
    if (loading || !widget.current) return
    setLoading(true)
    setGenerating(true)
    setFeedback('')
    setSuggestion('')
    try {
      const challenge = await giftChallenge(protection, widget.current, 'gift_ai')
      setSuggestion((await fetchGift<{ suggestion: string }>(GIFT_AI_API, { giftId, tone, challenge })).suggestion)
    } catch {
      setFeedback('A sugestão por IA está indisponível ou o limite foi atingido. Você pode escrever ou usar o exemplo.')
    } finally { setLoading(false); setGenerating(false) }
  }

  return <div className="gift-form">
    <div className="gift-field">
      <label htmlFor="gift-message">Mensagem de votos (opcional)</label>
      <textarea ref={textarea} id="gift-message" value={value.body} maxLength={MESSAGE_LIMIT} rows={4} aria-describedby="gift-message-privacy"
        onChange={event => {
          const body = event.target.value
          onChange({ body, consent: Boolean(body.trim()) && value.consent, mode: body ? value.mode : 'MANUAL' })
        }} />
      <p>{value.body.length}/{MESSAGE_LIMIT} caracteres</p>
    </div>
    <p id="gift-message-privacy">Sua mensagem é privada por padrão. A autorização é opcional e permite que os noivos aprovem a publicação do texto e da inicial do seu nome no mural.</p>
    <label className="gift-choice"><input type="checkbox" checked={value.consent} disabled={!value.body.trim()}
      onChange={event => onChange({ ...value, consent: event.target.checked })} /> Autorizo a publicação da mensagem e da minha inicial no mural após moderação</label>
    <details className="message-suggestions"><summary>Sugestões para a mensagem</summary>
      {protection.suggestion && <>
        <div className="gift-field"><label htmlFor="gift-message-tone">Tom da sugestão</label>
          <select disabled={loading} id="gift-message-tone" value={tone} onChange={event => setTone(event.target.value as MessageTone)}>
            {Object.entries(messageTones).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        <button className="rsvp-button" disabled={loading} type="button" onClick={() => void generate()}>Pedir sugestão por IA</button>
      </>}
      <button className="rsvp-button" type="button" disabled={loading || Boolean(value.body)} onClick={() => useText(fallback, 'MANUAL')}>Preencher com um exemplo</button>
      {value.body && !suggestion && <p>Para preencher com um exemplo, limpe o campo da mensagem.</p>}
      {loading && <p role="status">Preparando sugestão…</p>}
      {feedback && <p role="status">{feedback}</p>}
      {suggestion && <div className="gift-form">
        <p role="status" className="message-body">{suggestion}</p>
        <button className="rsvp-button" type="button" disabled={Boolean(value.body)} onClick={() => useText(suggestion, 'AI_ASSISTED')}>Usar sugestão no campo</button>
        {value.body && <p>Para usar a sugestão, limpe o campo da mensagem ou copie o trecho desejado.</p>}
        <button className="rsvp-button" type="button" onClick={() => setSuggestion('')}>Descartar sugestão</button>
      </div>}
      <div ref={widget} />
    </details>
  </div>
}

export function GiftMural() {
  const [offset, setOffset] = useState(0)
  const [list, setList] = useState<{ items: MuralEntry[]; hasMore: boolean }>()
  const [failed, setFailed] = useState(false)
  const [revision, reload] = useState(0)
  useEffect(() => {
    let active = true
    let latest = 0
    const refresh = () => {
      const sequence = ++latest
      void fetchGift<{ items: MuralEntry[]; hasMore: boolean }>(`${MURAL_API}?offset=${offset}`).then(
        items => { if (active && latest === sequence) { setList(items); setFailed(false) } },
        () => { if (active && latest === sequence) { setList(undefined); setFailed(true) } })
    }
    const reset = () => { setList(undefined); refresh() }
    const timer = window.setInterval(refresh, 15_000)
    window.addEventListener('pageshow', reset)
    window.addEventListener('pagehide', clear)
    document.addEventListener('visibilitychange', onVisibility)
    function clear() { latest++; setList(undefined) }
    function onVisibility() { if (document.hidden) clear(); else reset() }
    refresh()
    return () => {
      active = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pageshow', reset)
      window.removeEventListener('pagehide', clear)
    }
  }, [offset, revision])

  return <section id="mural" className="content-panel gift-form" aria-labelledby="mural-title">
    <h2 id="mural-title">Mural de votos</h2>
    {failed ? <p role="status">O mural está indisponível no momento.</p>
      : !list ? <p role="status">Carregando mural…</p>
        : !list.items.length ? <p>Nenhuma mensagem publicada nesta página.</p>
          : <ul className="mural-list">{list.items.map(({ body, author }, index) =>
            <li key={index}><blockquote className="message-body">{body}</blockquote><p>{author}</p></li>)}</ul>}
    {(offset > 0 || list?.hasMore) && <div className="gift-pagination">
      <button type="button" className="rsvp-button" disabled={!offset} onClick={() => { setList(undefined); setOffset(offset - 24) }}>Anterior no mural</button>
      <button type="button" className="rsvp-button" disabled={!list?.hasMore || offset + 24 > 10000} onClick={() => { setList(undefined); setOffset(offset + 24) }}>Próxima no mural</button>
    </div>}
    <Revocation changed={() => { setList(undefined); reload(value => value + 1) }} />
  </section>
}

function Revocation({ changed }: { changed: () => void }) {
  const [receipt, setReceipt] = useState('')
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const widget = useRef<HTMLDivElement>(null)
  async function withdraw(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !widget.current) return
    const value = receipt.trim()
    if (!isMessageReceipt(value)) { setFeedback('Confira o comprovante de 64 caracteres.'); return }
    setBusy(true)
    setFeedback('')
    try {
      const protection = await fetchGift<GiftProtection>(`${GIFTS_API}/protection`)
      const challenge = await giftChallenge(protection, widget.current, 'gift_revoke')
      await fetchGift(REVOKE_API, { receipt: value, challenge })
      setReceipt('')
      setFeedback('Pedido processado. Se o comprovante correspondia a uma autorização, ela foi retirada.')
      changed()
    } catch { setFeedback('A retirada está indisponível no momento. Guarde o comprovante para tentar novamente.') }
    finally { setBusy(false) }
  }
  return <details id="retirar-autorizacao" className="message-suggestions">
    <summary>Retirar autorização de publicação</summary>
    <form className="gift-form" onSubmit={event => void withdraw(event)}>
      <p>Use o comprovante privado que você guardou no envio. Se perdeu o comprovante, peça ajuda aos noivos.</p>
      <div className="gift-field"><label htmlFor="mural-receipt">Comprovante privado</label>
        <input id="mural-receipt" type="password" autoComplete="off" value={receipt} maxLength={64} required disabled={busy}
          onChange={event => setReceipt(event.target.value)} /></div>
      <button className="rsvp-button" disabled={busy}>Retirar autorização</button>
    </form>
    <div ref={widget} />
    {feedback && <p role="status">{feedback}</p>}
  </details>
}
