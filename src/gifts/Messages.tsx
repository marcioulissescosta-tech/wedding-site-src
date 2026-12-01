import { useRef, useState, type FormEvent } from 'react'
import type { GiftProtection } from '../../shared/gifts'
import { GIFT_AI_API, MESSAGE_LIMIT, REVOKE_API, REVOKE_PROTECTION_API, isMessageReceipt, messageTones, type MessageInput, type MessageTone } from '../../shared/messages'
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

export function Revocation() {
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
      const protection = await fetchGift<GiftProtection>(REVOKE_PROTECTION_API)
      const challenge = await giftChallenge(protection, widget.current, 'gift_revoke')
      await fetchGift(REVOKE_API, { receipt: value, challenge })
      setReceipt('')
      setFeedback('Pedido processado. Se o comprovante correspondia a uma autorização, ela foi retirada.')
    } catch { setFeedback('A retirada está indisponível no momento. Guarde o comprovante para tentar novamente.') }
    finally { setBusy(false) }
  }
  return <section className="photo-journey-card" aria-labelledby="retirar-autorizacao">
    <h2 id="retirar-autorizacao" tabIndex={-1}>Retirar autorização de um recado</h2>
    <p>Use o comprovante privado que você guardou no envio. Se perdeu o comprovante, peça ajuda aos noivos.</p>
    <form onSubmit={event => void withdraw(event)} aria-busy={busy}>
      <label className="photo-input-label" htmlFor="mural-receipt">Comprovante privado</label>
      <input className="photo-input" id="mural-receipt" type="password" autoComplete="off" placeholder="Cole seu comprovante"
        value={receipt} maxLength={64} required disabled={busy} onChange={event => setReceipt(event.target.value)} />
      <div ref={widget} />
      <div className="photo-journey-actions">
        <button className="photo-journey-button" disabled={busy}>Retirar autorização</button>
      </div>
    </form>
    <p className="privacy-feedback" role="status">{busy ? 'Processando a retirada…' : feedback}</p>
  </section>
}
