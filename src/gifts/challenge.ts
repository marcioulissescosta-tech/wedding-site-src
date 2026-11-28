import type { GiftProtection } from '../../shared/gifts'

type Widget = {
  render(element: HTMLElement, options: { sitekey: string; action: string; callback: (token: string) => void;
    'error-callback': () => void; 'expired-callback': () => void; 'timeout-callback': () => void; size: 'flexible' }): string
  remove(id: string): void
}

let loading: Promise<Widget> | undefined

function loadTurnstile(): Promise<Widget> {
  const read = () => (window as Window & { turnstile?: Widget }).turnstile
  const loaded = read()
  if (loaded) return Promise.resolve(loaded)
  loading ??= new Promise<Widget>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    script.referrerPolicy = 'no-referrer'
    script.onload = () => { const widget = read(); if (widget) resolve(widget); else reject(new Error('challenge_denied')) }
    script.onerror = () => reject(new Error('challenge_denied'))
    document.head.append(script)
  }).catch(error => { loading = undefined; throw error })
  return loading
}

export async function giftChallenge(protection: GiftProtection, container: HTMLElement, action: 'gift_sender' | 'gift_submit' | 'gift_ai' | 'gift_revoke' | 'invite_code' | 'gallery_batch' | 'gallery_withdraw') {
  if (protection.mode === 'local') return null
  if (protection.mode !== 'turnstile' || !protection.siteKey) throw new Error('protection_unavailable')
  const api = await loadTurnstile()
  const sitekey = protection.siteKey
  return new Promise<string>((resolve, reject) => {
    if (!container.isConnected) { reject(new Error('challenge_denied')); return }
    let widget: string | undefined
    const finish = (token?: string) => {
      window.clearTimeout(timeout)
      if (widget !== undefined) api.remove(widget)
      if (token) resolve(token)
      else reject(new Error('challenge_denied'))
    }
    const timeout = window.setTimeout(() => finish(), 120_000)
    try {
      widget = api.render(container, { sitekey, action, size: 'flexible', callback: finish,
        'error-callback': () => finish(), 'expired-callback': () => finish(), 'timeout-callback': () => finish() })
    } catch { finish() }
  })
}
