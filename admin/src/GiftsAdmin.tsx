import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type Ref } from 'react'
import type { EventOption, Page } from '../../shared/admin'
import { ADMIN_GIFTS_API, IMAGE_MAX_BYTES, IMAGE_MAX_SIDE, PIX_CONFIRMATION, type AdminCatalog, type AdminCatalogGift, type AdminGift, type GiftAuditRow, type GiftContributionRow, type PixAdmin } from '../../shared/gifts'
import type { AdminMessage, AdminMessagePage } from '../../shared/messages'
import { messageFor, request } from './api'
import { dateLabel, Dialog, Pagination, pageSize, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'
import './gifts-admin.css'

interface Operations { revision: number; pending: boolean; run: Run; confirm: Confirm }
type SavedForm = { onSaved: (form: HTMLFormElement) => void }
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

function integerCents(input: string) {
  const amount = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(input.trim())
  if (!amount) throw new Error('invalid_input')
  return Number(amount[1]) * 100 + Number((amount[2] ?? '').padEnd(2, '0'))
}

async function toPng(file: File): Promise<Blob> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || !file.size || file.size > IMAGE_MAX_BYTES) throw new Error('invalid_image')
  let bitmap: ImageBitmap
  try { bitmap = await createImageBitmap(file) } catch { throw new Error('invalid_image') }
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('invalid_image')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const image = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!image || image.size > IMAGE_MAX_BYTES) throw new Error('invalid_image')
    return image
  } finally { bitmap.close() }
}

function GiftForm({ gift, events, pending, run, onCreated, onSaved }: SavedForm & {
  gift?: AdminGift; events: EventOption[]; pending: boolean; run: Run; onCreated: (id: string) => void
}) {
  const prefix = useId()
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    let amount: number | undefined
    try { amount = integerCents(String(values.get('amount'))) } catch { /* The operation reports invalid input. */ }
    let createdId: string | undefined
    const saved = await run(async () => {
      if (amount === undefined) throw new Error('invalid_input')
      const body = { title: values.get('title'), description: values.get('description'),
        suggestedCents: amount, sortOrder: Number(values.get('order')) }
      const response = await request(gift ? `/gifts/${gift.id}` : '/gifts', gift ? 'PATCH' : 'POST',
        gift ? { ...body, version: gift.version } : { ...body, eventId: values.get('eventId') })
      if (!gift) createdId = ((await response.json()) as { id: string }).id
    }, gift && amount !== gift.suggestedCents ? 'Valor alterado. O Pix do presente precisa de nova proposta e aprovação.'
      : gift ? 'Presente atualizado.' : 'Presente criado como rascunho.')
    if (saved) {
      onSaved(form)
      if (createdId) onCreated(createdId)
    }
  }
  return <form onSubmit={event => void save(event)}>
    <fieldset disabled={pending}>
      {!gift && <div className="field"><label htmlFor={`${prefix}-event`}>Evento do presente</label>
        <select id={`${prefix}-event`} name="eventId" required><option value="">Selecione um evento</option>
          {events.map(event => <option key={event.id} value={event.id}>{dateLabel(event.deadline)} · {event.id}</option>)}
        </select></div>}
      <div className="field"><label htmlFor={`${prefix}-title`}>Nome do presente *</label>
        <input id={`${prefix}-title`} name="title" required maxLength={120} defaultValue={gift?.title} /></div>
      <div className="field"><label htmlFor={`${prefix}-description`}>Descrição *</label>
        <textarea id={`${prefix}-description`} name="description" required maxLength={1000} rows={3} defaultValue={gift?.description} /></div>
      <div className="field"><label htmlFor={`${prefix}-amount`}>Valor fixo (R$)</label>
          <input id={`${prefix}-amount`} name="amount" inputMode="decimal" placeholder="0,00" required maxLength={11}
            defaultValue={gift ? (gift.suggestedCents / 100).toFixed(2).replace('.', ',') : ''} /></div>
      <input name="order" type="hidden" value={gift?.sortOrder ?? 999999} />
      {gift && <p className="gift-notice" data-private="true">Alterar o valor suspende o Pix deste presente e exige nova aprovação.</p>}
      <button className="primary">{gift ? 'Salvar presente' : 'Criar presente'}</button>
    </fieldset>
  </form>
}

function GiftImage({ gift, pending, run, confirm, onSaved }: { gift: AdminGift } & SavedForm & Pick<Operations, 'pending' | 'run' | 'confirm'>) {
  const id = useId()
  const [preview, setPreview] = useState<string>()
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    if (submitter instanceof HTMLButtonElement && submitter.value === 'alt') {
      const saved = await run(async () => {
        await request(`/gifts/${gift.id}/image`, 'PATCH', { version: gift.version, alt: fields.get('alt') })
      }, 'Texto alternativo atualizado.')
      if (saved) onSaved(form)
      return
    }
    const success = await run(async () => {
      const file = fields.get('image')
      if (!(file instanceof File)) throw new Error('invalid_image')
      const body = await toPng(file)
      const response = await fetch(`${ADMIN_GIFTS_API}/${gift.id}/image`, { method: 'PUT', mode: 'same-origin',
        credentials: 'same-origin', redirect: 'error', referrerPolicy: 'origin', cache: 'no-store', body,
        headers: { 'Content-Type': 'image/png', 'If-Match': String(gift.version), 'X-Gift-Alt': encodeURIComponent(String(fields.get('alt'))) } })
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error)
    }, 'Imagem salva como privada. Publique o presente para exibi-la no catálogo.')
    if (success) { form.reset(); setPreview(undefined); onSaved(form) }
  }
  return <section className="gift-admin-image">
    {gift.mediaId && <img src={`${ADMIN_GIFTS_API}/${gift.id}/image`} alt={gift.alt ?? ''} />}
    <form onSubmit={event => void upload(event)}><fieldset disabled={pending}>
      <div className="field"><label htmlFor={`${id}-file`}>Selecionar imagem (PNG, JPEG ou WebP, até 3 MB)</label>
        <input id={`${id}-file`} name="image" type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
          const file = event.target.files?.[0]
          setPreview(file && file.size <= IMAGE_MAX_BYTES && ['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ? URL.createObjectURL(file) : undefined)
        }} /></div>
      {preview && <img src={preview} alt="Prévia da imagem selecionada" />}
      <div className="field"><label htmlFor={`${id}-alt`}>Texto alternativo da imagem</label>
        <input id={`${id}-alt`} name="alt" required maxLength={160} defaultValue={gift.alt ?? ''} /></div>
      <div className="actions">
        {gift.mediaId && <button value="alt">Salvar texto alternativo</button>}
        <button>{gift.mediaId ? 'Substituir imagem' : 'Enviar imagem'}</button>
      </div>
    </fieldset></form>
    {gift.mediaId && <button disabled={pending} onClick={() => confirm('Remover imagem?', 'A imagem deixará de ser entregue pelo catálogo.', async () => {
      await run(async () => { await request(`/gifts/${gift.id}/image`, 'DELETE', { version: gift.version }) }, 'Imagem removida.')
    })}>Remover imagem</button>}
  </section>
}

function GiftQr({ src, simulation }: { src: string; simulation: boolean }) {
  const [unavailable, setUnavailable] = useState(false)
  if (unavailable) return <p>Prévia do QR Code indisponível.</p>
  return <div>
    {simulation && <p><strong>SIMULAÇÃO — NÃO REALIZAR PAGAMENTO</strong></p>}
    <img className="gift-admin-qr" width={220} src={src} alt={simulation ? 'QR de simulação' : 'QR Code Pix do presente'}
      onError={() => setUnavailable(true)} />
  </div>
}

const pixKinds = { SIMULATION: 'Simulação local', EMV: 'BR Code EMV', BANK_LINK_WITH_VERIFIABLE_QR: 'Link de banco com QR' }

function PixSettings({ gift, revision, pending, run, confirm, onSaved }: { gift: AdminGift } & Operations & SavedForm) {
  const [link, setLink] = useState(false)
  const base = `/gifts/${gift.id}/pix`
  const query = useQuery<PixAdmin>(base, revision)
  const data = query.data
  const proposal = data?.proposal
  const busy = pending || query.refreshing

  function submit(event: FormEvent<HTMLFormElement>, step: 'proposal' | 'approval') {
    event.preventDefault()
    if (!data) return
    const form = event.currentTarget
    const fields = new FormData(form)
    const common = { version: data.version, payload: fields.get('payload'), confirmation: fields.get('confirmation') }
    const body = step === 'approval' ? { ...common, proposalId: proposal?.id }
      : { ...common, kind: data.simulation ? 'SIMULATION' : link ? 'BANK_LINK_WITH_VERIFIABLE_QR' : 'EMV',
        receiver: fields.get('receiver'), bankUrl: fields.get('bankUrl'), qrPayload: fields.get('qrPayload') || null }
    void run(async () => {
      await request(base + '/' + step, 'POST', body)
      form.reset()
      onSaved(form)
    }, step === 'proposal' ? 'Proposta Pix aguarda a segunda identidade.' : 'Configuração Pix aprovada e publicada.')
  }

  return <section aria-label="Configuração Pix">
      <p>Valor fixo {money.format(gift.suggestedCents / 100)}. Confira o destino e o valor antes de autorizar outra cobrança.</p>
      <QueryFeedback {...query} />
      {data && <>
        <section className="gift-pix-step" aria-label="Situação atual do Pix">
          <h4>Situação atual</h4>
          <p><span className="gift-pill" data-state={data.current && gift.published ? 'ok' : 'neutral'}>
            {data.current ? gift.published ? 'Pix publicado' : 'Pix oculto no catálogo'
              : data.last?.state === 'SUSPENDED' ? 'Pix suspenso'
                : data.last?.state === 'REVOKED' ? 'Pix revogado' : proposal ? 'Pix aguardando aprovação' : 'Pix não configurado'}
          </span></p>
          {data.current && <p>{pixKinds[data.current.kind]} · {data.current.receiver}</p>}
          {!data.current && data.last?.state === 'SUSPENDED' && <p>Envie uma nova proposta para o valor atual.</p>}
          {data.current?.cents === gift.suggestedCents && <GiftQr key={data.current.id}
            src={`${ADMIN_GIFTS_API}/${gift.id}/pix/qr?version=${data.current.version}`} simulation={data.current.kind === 'SIMULATION'} />}
        </section>
        {proposal && <section className="gift-pix-step gift-pix-review" aria-label="Proposta pendente">
          <h4>Proposta pendente</h4>
          <p>{proposal.receiver} · {money.format(proposal.cents / 100)} · {pixKinds[proposal.kind]} · Expira {dateLabel(proposal.expiresAt)}</p>
          {proposal.own ? <p>Outra identidade autorizada deve aprovar.</p> : <form key={proposal.id} onSubmit={event => submit(event, 'approval')}>
            <fieldset disabled={busy || !gift.published}>
              <label>Redigite o material da proposta<input name="payload" required maxLength={512} autoComplete="off" spellCheck={false} /></label>
              <label>Digite {PIX_CONFIRMATION} para aprovar<input name="confirmation" required autoComplete="off" /></label>
              <button className="primary">Aprovar e publicar Pix</button>
            </fieldset>
            {!gift.published && <p>Publique o presente antes de aprovar o Pix.</p>}
          </form>}
        </section>}
        <section className="gift-pix-step" aria-label="Nova proposta Pix">
        <h4>Nova proposta</h4>
        {data.simulation
          ? <p className="gift-notice"><strong>SIMULAÇÃO — NÃO REALIZAR PAGAMENTO</strong></p>
          : <p className="gift-notice">O BR Code é conferido localmente. A confirmação de emissão e a verificação de links pelo banco aguardam integração.</p>}
        <form key={`propose-${data.version}-${gift.suggestedCents}`} onSubmit={event => submit(event, 'proposal')}>
          <fieldset disabled={busy}>
            {!data.simulation && <label>Modalidade
              <select value={link ? 'link' : 'emv'} onChange={event => setLink(event.target.value === 'link')}>
                <option value="emv">BR Code EMV</option><option value="link">Link de banco com QR</option>
              </select></label>}
            {!data.simulation && link && <label>URL bancária HTTPS<input name="bankUrl" type="url" required maxLength={512} autoComplete="off" /></label>}
            <label>{data.simulation ? 'Código de simulação' : 'BR Code fornecido pelo banco'}
              <input name="payload" required={data.simulation || !link} maxLength={data.simulation ? 45 : 512} autoComplete="off" spellCheck={false} /></label>
            {!data.simulation && <label>Texto decodificado do QR bancário, se fornecido
              <input name="qrPayload" maxLength={512} autoComplete="off" spellCheck={false} /></label>}
            <label>Recebedor<input name="receiver" required maxLength={25} readOnly={data.simulation}
              defaultValue={data.simulation ? 'RECEBEDOR FICTICIO' : ''} /></label>
            <label>Digite {PIX_CONFIRMATION} para propor<input name="confirmation" required autoComplete="off" /></label>
            <button>Propor configuração Pix</button>
          </fieldset>
        </form>
        </section>
        {(data.current || proposal) && <button className="gift-destructive" disabled={busy} onClick={() => confirm('Revogar Pix deste presente?',
          'A configuração publicada e a proposta pendente deste presente perderão efeito.', async () => {
            await run(async () => { await request(base + '/revoke', 'POST', { version: data.version, confirmation: PIX_CONFIRMATION }) }, 'Pix revogado.')
          })}>Revogar Pix</button>}
      </>}
  </section>
}

function GiftReports({ revision }: { revision: number }) {
  const [mode, setMode] = useState('')
  const [gift, setGift] = useState('')
  const [giftFilter, setGiftFilter] = useState('')
  const [offset, setOffset] = useState(0)
  const rows = useQuery<Page<GiftContributionRow>>(`/gifts/contributions?limit=${pageSize}&offset=${offset}${mode ? `&mode=${mode}` : ''}${giftFilter ? `&giftId=${encodeURIComponent(giftFilter)}` : ''}`, revision)
  return <section className="gift-editor-section">
      <p>Estes registros são declarações identificadas. O recebimento do Pix não foi confirmado pelo sistema.</p>
      <form onSubmit={event => { event.preventDefault(); setOffset(0); setGiftFilter(gift.trim()) }}>
        <div className="field-grid">
          <div className="field"><label htmlFor="gift-report-id">Código do presente</label><input id="gift-report-id" value={gift} maxLength={36} onChange={event => setGift(event.target.value)} /></div>
          <div className="field"><label htmlFor="gift-report-mode">Tipo de identificação</label><select id="gift-report-mode" value={mode} onChange={event => { setOffset(0); setMode(event.target.value) }}>
            <option value="">Todos</option><option value="FREE">Nome informado</option><option value="INVITED">Grupo com convite</option>
          </select></div>
        </div><button>Aplicar filtros</button>
      </form>
      <QueryFeedback {...rows} />
      {rows.data && <>
        {rows.data.items.length === 0 && <p>Nenhum registro para este filtro.</p>}
        <ul className="cards">{rows.data.items.map(row => <li key={row.id}><h3>{row.title}</h3><p>{row.senderName}</p>
          <p>{row.mode === 'FREE' ? 'Nome informado' : 'Grupo com convite'} · Declarado · {dateLabel(row.declaredAt)}</p></li>)}</ul>
        <Pagination offset={offset} hasMore={rows.data.hasMore} move={setOffset} />
      </>}
    </section>
}

function GiftAudit({ revision }: { revision: number }) {
  const [auditOffset, setAuditOffset] = useState(0)
  const audit = useQuery<Page<GiftAuditRow>>(`/gifts/audit?limit=${pageSize}&offset=${auditOffset}`, revision)
  return <section className="gift-editor-section"><QueryFeedback {...audit} />
      {audit.data && <>
        {audit.data.items.length === 0 && <p>Sem eventos de auditoria.</p>}
        <ul className="cards">{audit.data.items.map(entry => <li key={entry.id}><h3>{entry.action}</h3>
          <p>{entry.result} · {dateLabel(entry.occurredAt)}</p><p>Ator {entry.actor.slice(0, 16)} · Alvo {entry.targetId}</p></li>)}</ul>
        <Pagination offset={auditOffset} hasMore={audit.data.hasMore} move={setAuditOffset} />
      </>}
    </section>
}

const catalogSize = 9
const catalogFilters = [['', 'Todos'], ['1', 'Publicados'], ['0', 'Não publicados']] as const
const reportFilters = [['queue', 'Fila de moderação'], ['', 'Todos'], ['PENDING_REVIEW', 'Pendentes'], ['APPROVED', 'Aprovados'],
  ['REJECTED', 'Rejeitados'], ['PRIVATE', 'Privados'], ['UNPUBLISHED', 'Despublicados']] as const
const messageLabels = { PRIVATE: 'Privado', PENDING_REVIEW: 'Pendente', APPROVED: 'Aprovado', REJECTED: 'Rejeitado', UNPUBLISHED: 'Despublicado' }
const pixLabels = { PROPOSED: 'Pix em análise', PUBLISHED: 'Pix configurado', REVOKED: 'Pix revogado', SUSPENDED: 'Pix suspenso' }
type GiftPositionOption = Pick<AdminGift, 'id' | 'title' | 'version'>

function useGiftAction(run: Run) {
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>()
  const localRun: Run = (task, success) => {
    setFeedback(undefined)
    return run(async () => {
      try {
        await task()
        setFeedback({ text: success, error: false })
      } catch (error) {
        setFeedback({ text: messageFor(error), error: true })
        throw error
      }
    }, success)
  }
  return { run: localRun, feedback: feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>,
    reset: () => setFeedback(undefined) }
}

function positionGift(gift: GiftPositionOption, reference: GiftPositionOption, position: 'before' | 'after', run: Run) {
  return run(async () => {
    await request('/gifts/' + gift.id + '/position', 'PATCH', { version: gift.version, referenceId: reference.id,
      referenceVersion: reference.version, position })
  }, 'Ordem do catálogo atualizada.')
}

function GiftPosition({ gift, revision, pending, run, onSaved }: Operations & SavedForm & { gift: AdminGift }) {
  const id = useId()
  const options = useQuery<GiftPositionOption[]>('/gifts/positions?eventId=' + encodeURIComponent(gift.eventId), revision)
  const references = options.data?.filter(row => row.id !== gift.id)
  if (!references) return <QueryFeedback {...options} />
  if (!references.length) return <p>Este é o primeiro presente do evento.</p>
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const reference = references?.find(row => row.id === fields.get('reference'))
    if (reference && await positionGift(gift, reference, fields.get('position') === 'before' ? 'before' : 'after', run)) onSaved(form)
  }
  return <form className="gift-position" onSubmit={event => void save(event)}><fieldset disabled={pending || options.refreshing}>
    <div className="field-grid">
      <div><label htmlFor={id + '-position'}>Posicionar</label>
        <select id={id + '-position'} name="position"><option value="after">Depois de</option><option value="before">Antes de</option></select></div>
      <div><label htmlFor={id + '-reference'}>Presente de referência</label>
        <select id={id + '-reference'} name="reference" required><option value="">Selecione</option>
          {references.map(row => <option key={row.id} value={row.id}>{row.title}</option>)}</select></div>
    </div>
    <button type="submit">Atualizar ordem</button>
  </fieldset></form>
}

function GiftDrawer({ title, close, busy, trigger, children, closeLabel = 'Fechar' }: {
  title: string; close: () => void; busy?: boolean; trigger: HTMLElement | null; children: ReactNode; closeLabel?: string
}) {
  return <Dialog title={title} close={close} busy={busy} returnFocus={trigger} className="gift-drawer" initialFocus=".gift-drawer-close">
    <div className="gift-drawer-body">{children}</div>
    <button className="gift-drawer-close" type="button" disabled={busy} onClick={close} aria-label="Fechar painel"><span aria-hidden="true">×</span>Fechar</button>
    <div className="gift-drawer-footer"><button type="button" disabled={busy} onClick={close}>{closeLabel}</button></div>
  </Dialog>
}

function GiftEditor({ id, events, close, onArchived, trigger, ...ops }: Operations & {
  id: string; events: EventOption[]; close: () => void; onArchived: () => void; trigger: HTMLElement | null
}) {
  const [giftId, setGiftId] = useState(id)
  const dirty = useRef(new Set<HTMLFormElement>())
  const onSaved = (form: HTMLFormElement) => { dirty.current.delete(form) }
  const { run, feedback } = useGiftAction(ops.run)
  const detail = useQuery<AdminGift>(giftId ? '/gifts/' + giftId : undefined, ops.revision)
  const gift = detail.data
  const busy = ops.pending || Boolean(detail.refreshing)
  function dismiss() {
    if ([...dirty.current].some(form => form.isConnected)) {
      ops.confirm('Descartar alterações?', 'Os dados ainda não salvos neste painel serão descartados.', async () => close())
    } else close()
  }
  const published = Boolean(gift?.published)
  return <GiftDrawer title={id ? 'Editar presente' + (gift ? ' · ' + gift.title : '') : 'Novo presente'} close={dismiss} busy={busy} trigger={trigger}>
    {feedback}
    {giftId && <QueryFeedback {...detail} />}
    <div onChange={event => {
      if (event.target instanceof HTMLElement) {
        const form = event.target.closest('form')
        if (form) dirty.current.add(form)
      }
    }}>
    <p className="gift-notice">{id ? 'Edite os dados, a imagem e a proposta Pix sem sair desta tela.' : 'Salve os dados obrigatórios e complete a imagem e o Pix neste painel.'}</p>
    <section className="gift-editor-section">
      <h3>1 · Dados do presente</h3>
      {(!giftId || gift) && <GiftForm key={gift ? JSON.stringify([gift.title, gift.description, gift.suggestedCents]) : ''}
        gift={gift} events={events} pending={busy} run={run} onCreated={setGiftId} onSaved={onSaved} />}
      {gift && <GiftPosition gift={gift} {...ops} pending={busy} run={run} onSaved={onSaved} />}
    </section>
    <section className="gift-editor-section" aria-label="Imagem representativa">
      <h3>2 · Imagem representativa</h3>
      {gift ? <GiftImage key={gift.mediaId ?? ''} gift={gift} {...ops} pending={busy} run={run} onSaved={onSaved} /> : <p>Salve os dados para adicionar uma imagem.</p>}
    </section>
    <section className="gift-editor-section">
      <h3>3 · Configuração Pix</h3>
      {gift ? <PixSettings gift={gift} {...ops} pending={busy} run={run} onSaved={onSaved} /> : <p>Salve os dados do presente para propor o Pix.</p>}
    </section>
    {gift && <section className="gift-publication" aria-label="Publicação do presente">
      <h3>Publicação</h3><p>O presente só aparece aos convidados após publicação explícita. A proposta Pix tem aprovação independente.</p>
      <p className="gift-code">Código do presente <code>{gift.id}</code></p>
      <button className={published ? 'gift-destructive' : 'primary'} disabled={busy} type="button" onClick={() => ops.confirm(published ? 'Despublicar presente?' : 'Publicar presente?',
        published ? 'O presente e sua imagem sairão do catálogo.' : 'O presente e a imagem vinculada ficarão disponíveis no catálogo.', async () => {
          await run(async () => { await request('/gifts/' + gift.id + '/publication', 'POST', { version: gift.version, published: !published }) },
            published ? 'Presente despublicado.' : 'Presente publicado.')
        })}>{published ? 'Despublicar presente' : 'Publicar presente'}</button>
      <div className="gift-danger"><button disabled={busy} type="button" onClick={() => ops.confirm('Excluir presente?', 'O catálogo ocultará o item e preservará as declarações anteriores.', async () => {
        if (await run(async () => { await request('/gifts/' + gift.id + '/archive', 'POST', { version: gift.version }) }, 'Presente excluído do catálogo.')) onArchived()
      })}>Excluir presente</button></div>
    </section>}
    </div>
  </GiftDrawer>
}

function GiftFilters<T extends string>({ search, filter, filters, placeholder, count, updateSearch, updateFilter, inputRef }: {
  search: string; filter: T; filters: ReadonlyArray<readonly [T, string]>; placeholder: string
  count: (value: T) => number | undefined
  updateSearch: (text: string) => void; updateFilter: (filter: T) => void
  inputRef: Ref<HTMLInputElement>
}) {
  return <div className="gift-filters">
    <div className="gift-search"><input ref={inputRef} type="search" placeholder={placeholder} aria-label={placeholder.replace(/…$/, '')} value={search}
      maxLength={120} onChange={event => updateSearch(event.target.value)} /></div>
    <div className="gift-filter-buttons" role="group" aria-label="Filtrar por situação">{filters.map(([value, label]) => <button key={value} type="button"
      aria-pressed={filter === value} onClick={() => updateFilter(value)}>{label}
      {count(value) !== undefined && <span aria-hidden="true">{count(value)}</span>}</button>)}</div>
  </div>
}

function GiftPager({ offset, total, hasMore, move }: { offset: number; total: number; hasMore: boolean; move: (value: number) => void }) {
  return <nav className="gift-pagination" aria-label="Paginação">
    <span>{total && offset < total ? (offset + 1) + '–' + Math.min(offset + catalogSize, total) + ' de ' + total + ' registros' : '0 registros'}</span>
    <div className="actions"><button type="button" disabled={offset === 0} onClick={() => move(offset - catalogSize)}>Anterior</button>
      <span>{offset / catalogSize + 1} / {Math.max(1, Math.ceil(total / catalogSize))}</span>
      <button type="button" disabled={!hasMore || offset + catalogSize > 10000} onClick={() => move(offset + catalogSize)}>Próxima</button></div>
  </nav>
}

function GiftMetrics({ data }: { data?: AdminCatalog['metrics'] }) {
  if (!data) return null
  return <div className="gift-metrics">
    {[[data.active, 'Presentes ativos'], [data.published, 'Publicados'], [data.review, 'Pix em análise'], [data.messages, 'Recados recebidos']].map(([total, label]) =>
      <div key={label}><strong>{total}</strong><span>{label}</span></div>)}
  </div>
}

function GiftCatalog({ events, ...ops }: Operations & { events: EventOption[] }) {
  const [offset, setOffset] = useState(0)
  const [search, setSearch] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  const [filter, setFilter] = useState<(typeof catalogFilters)[number][0]>('')
  const [editor, setEditor] = useState<{ id: string; trigger: HTMLElement }>()
  const archived = useRef<string | null>(null)
  const [auditTrigger, setAuditTrigger] = useState<HTMLElement>()
  const [dragged, setDragged] = useState<AdminCatalogGift>()
  const audit = useGiftAction(ops.run)
  const params = new URLSearchParams({ limit: String(catalogSize), offset: String(offset) })
  if (search.trim()) params.set('q', search.trim())
  if (filter) params.set('published', filter)
  const catalog = useQuery<AdminCatalog>('/gifts/catalog?' + params, ops.revision)
  useEffect(() => {
    if (!archived.current || editor || catalog.refreshing || (!catalog.data && !catalog.error)
      || catalog.data?.items.some(item => item.id === archived.current)) return
    archived.current = null
    searchInput.current?.focus()
  }, [editor, catalog.refreshing, catalog.data, catalog.error])
  const dragEnabled = !search.trim() && !filter && !ops.pending && !catalog.refreshing
  return <>
    <GiftMetrics data={catalog.data?.metrics} />
    <section className="gift-surface" aria-labelledby="gifts-admin-title">
      <header className="gift-surface-header"><div><h2 id="gifts-admin-title">Catálogo de presentes</h2>
        <p>Cadastre ou edite dados, imagem e Pix. Arraste para ordenar ou use o seletor no editor.</p></div>
        <div className="actions"><button type="button" onClick={event => { audit.reset(); setAuditTrigger(event.currentTarget) }}>Auditoria</button>
          <button className="primary" type="button" disabled={!events.length || ops.pending}
            onClick={event => setEditor({ id: '', trigger: event.currentTarget })}><span aria-hidden="true">+ </span>Novo presente</button></div>
      </header>
      <GiftFilters inputRef={searchInput} search={search} filter={filter} filters={catalogFilters} placeholder="Buscar presente…"
        count={value => catalog.data?.counts[value === '1' ? 'published' : value === '0' ? 'draft' : 'all']}
        updateSearch={value => { setSearch(value); setOffset(0) }} updateFilter={value => { setFilter(value); setOffset(0) }} />
      <QueryFeedback {...catalog} />
      {catalog.data && <>
        <div className="gift-table" tabIndex={0} role="region" aria-label="Tabela do catálogo">
          <table><thead><tr><th scope="col">Ordem</th><th scope="col">Presente</th><th scope="col">Valor</th>
            <th scope="col">Situação</th><th scope="col">Recados</th><th scope="col">Ações</th></tr></thead>
            <tbody>{catalog.data.items.map(gift => <tr key={gift.id}
              onDragOver={event => { if (dragEnabled && dragged?.eventId === gift.eventId && dragged.id !== gift.id) event.preventDefault() }}
              onDrop={event => {
                event.preventDefault()
                if (dragEnabled && dragged?.eventId === gift.eventId && dragged.id !== gift.id) void positionGift(dragged, gift, 'before', ops.run)
                setDragged(undefined)
              }}>
              <td data-label="Ordem"><span className="gift-order" draggable={dragEnabled} title={dragEnabled ? 'Arraste para reordenar' : undefined}
                onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', gift.id); setDragged(gift) }}
                onDragEnd={() => setDragged(undefined)}><span aria-hidden="true">⠿ </span>{gift.position}</span></td><td data-label="Presente"><div><strong>{gift.title}</strong><small>{gift.description}</small>
                <small>{gift.pixState ? pixLabels[gift.pixState] : 'Pix não configurado'} · {gift.mediaId ? 'Imagem cadastrada' : 'Sem imagem'}</small></div></td>
              <td data-label="Valor">{money.format(gift.suggestedCents / 100)}</td>
              <td data-label="Situação"><span className="gift-pill" data-state={gift.published ? 'ok' : 'neutral'}>{gift.published ? 'Publicado' : 'Não publicado'}</span></td>
              <td data-label="Recados"><div>{gift.messageCount}<small>Comprados {gift.declarationCount}</small></div></td>
              <td data-label="Ações"><button type="button" aria-label={'Editar ' + gift.title} disabled={ops.pending}
                onClick={event => setEditor({ id: gift.id, trigger: event.currentTarget })}>Editar</button></td>
            </tr>)}</tbody>
          </table>
        </div>
        {!catalog.data.items.length && <p className="gift-empty">Nenhum presente no catálogo para este filtro.</p>}
        <GiftPager offset={offset} total={catalog.data.total} hasMore={catalog.data.hasMore} move={setOffset} />
      </>}
    </section>
    {editor && <GiftEditor {...ops} id={editor.id} trigger={editor.trigger} events={events} close={() => setEditor(undefined)}
      onArchived={() => {
        archived.current = editor.id
        setEditor(undefined)
      }} />}
    {auditTrigger && <GiftDrawer title="Auditoria de presentes e Pix" close={() => setAuditTrigger(undefined)} busy={ops.pending} trigger={auditTrigger}>
      {audit.feedback}
      <GiftAudit revision={ops.revision} />
      <button disabled={ops.pending} onClick={() => void audit.run(async () => {
        const result = await (await request('/gifts/media/cleanup', 'POST', {})).json() as { pending: number }
        if (result.pending) throw new Error('media_cleanup_pending')
      }, 'Limpeza de imagens pendentes executada.')}>Repetir limpeza de imagens</button>
    </GiftDrawer>}
  </>
}

function MessageStatus({ message }: { message: AdminMessage }) {
  const state = message.revokedAt !== null ? 'neutral' : message.status === 'APPROVED' ? 'ok' : message.status === 'PENDING_REVIEW' ? 'wait' : 'neutral'
  return <span className="gift-pill" data-state={state}>{message.revokedAt !== null ? 'Consentimento revogado' : messageLabels[message.status]}</span>
}

const moderation = {
  APPROVE: ['Publicar', 'Publicar recado?', 'O recado poderá aparecer no Mural enquanto o consentimento for válido.', 'Mensagem aprovada.'],
  REJECT: ['Rejeitar', 'Rejeitar recado?', 'O recado ficará fora do Mural.', 'Mensagem rejeitada.'],
  UNPUBLISH: ['Despublicar', 'Despublicar recado?', 'O recado sairá do Mural.', 'Mensagem despublicada.'],
} as const

function MessageActions({ message, pending, confirm, run }: { message: AdminMessage } & Pick<Operations, 'pending' | 'confirm' | 'run'>) {
  if (!message.consent || message.revokedAt !== null) return null
  const actions = message.status === 'PENDING_REVIEW' ? ['APPROVE', 'REJECT'] as const
    : message.status === 'APPROVED' ? ['UNPUBLISH', 'REJECT'] as const : []
  return <>{actions.map(action => {
    const [label, title, body, success] = moderation[action]
    return <button key={action} type="button" className={action === 'APPROVE' ? undefined : 'gift-destructive'} disabled={pending} onClick={() => confirm(title, body, async () => {
      await run(async () => { await request('/gifts/messages/' + message.id + '/moderation', 'POST', { action, version: message.version }) }, success)
    })}>{label}</button>
  })}</>
}

function GiftMessages(ops: Operations) {
  const [offset, setOffset] = useState(0)
  const [search, setSearch] = useState('')
  const searchInput = useRef<HTMLInputElement>(null)
  const [filter, setFilter] = useState<(typeof reportFilters)[number][0]>('')
  const [review, setReview] = useState<{ message: AdminMessage; trigger: HTMLElement }>()
  const restoreSearch = useRef(false)
  const [contributions, setContributions] = useState<HTMLElement>()
  const reviewAction = useGiftAction(ops.run)
  const params = new URLSearchParams({ limit: String(catalogSize), offset: String(offset), view: 'reports' })
  if (search.trim()) params.set('q', search.trim())
  if (filter === 'queue') params.set('queue', '1')
  else if (filter) params.set('status', filter)
  const rows = useQuery<AdminMessagePage>('/gifts/messages?' + params, ops.revision)
  const metrics = useQuery<AdminCatalog['metrics']>('/gifts/catalog/metrics', ops.revision)
  const reviewed = review && (rows.data?.items.find(row => row.id === review.message.id) ?? review.message)
  const changed = reviewed && !rows.data?.items.some(row => row.id === reviewed.id)
  useEffect(() => {
    if (review || !restoreSearch.current) return
    restoreSearch.current = false
    searchInput.current?.focus()
  }, [review])
  return <>
    <GiftMetrics data={metrics.data} />
    <section className="gift-surface" aria-labelledby="gift-reports-title">
      <header className="gift-surface-header"><div><h2 id="gift-reports-title">Recados aos noivos</h2>
        <p>Leia o recado antes de decidir pela publicação no mural. A moderação respeita a autorização do remetente.</p></div>
        <button type="button" onClick={event => setContributions(event.currentTarget)}>Contribuições identificadas</button>
      </header>
      <GiftFilters inputRef={searchInput} search={search} filter={filter} filters={reportFilters} placeholder="Buscar recado, pessoa ou presente…"
        count={value => rows.data?.counts[value || 'all']}
        updateSearch={value => { setSearch(value); setOffset(0) }} updateFilter={value => { setFilter(value); setOffset(0) }} />
      <QueryFeedback {...rows} />
      {rows.data && <>
        <div className="gift-table gift-message-table" tabIndex={0} role="region" aria-label="Tabela de recados">
          <table><thead><tr><th scope="col">Recado</th><th scope="col">Identificação</th><th scope="col">Data</th>
            <th scope="col">Presente</th><th scope="col">Ações</th></tr></thead>
            <tbody>{rows.data.items.map(message => <tr key={message.id}>
              <td data-label="Recado"><div><p>“{message.body}”</p><MessageStatus message={message} /></div></td><td data-label="Identificação">{message.sender}</td>
              <td data-label="Data">{new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(message.createdAt)}</td><td data-label="Presente">{message.title}</td>
              <td data-label="Ações"><div className="gift-message-actions"><button type="button" onClick={event => {
                reviewAction.reset(); setReview({ message, trigger: event.currentTarget })
              }}>Revisar</button>
                <MessageActions {...ops} pending={ops.pending || Boolean(rows.refreshing)} message={message} /></div></td>
            </tr>)}</tbody>
          </table>
        </div>
        {!rows.data.items.length && <p className="gift-empty">Nenhum recado para este filtro.</p>}
        <GiftPager offset={offset} total={rows.data.counts[filter || 'all']} hasMore={rows.data.hasMore} move={setOffset} />
      </>}
    </section>
    {review && reviewed && <GiftDrawer title={'Mensagem · ' + reviewed.sender} closeLabel="Voltar à fila"
      close={() => {
        restoreSearch.current = !review.trigger.isConnected
        setReview(undefined)
      }} busy={ops.pending || rows.refreshing} trigger={review.trigger}>
      {reviewAction.feedback}
      <div className="gift-review">
        <p className="gift-code">Presente associado: {reviewed.title}</p>
        <MessageStatus message={reviewed} />
        <p className="gift-notice" data-private={!reviewed.consent || reviewed.revokedAt !== null}>
          {reviewed.revokedAt !== null ? 'Consentimento revogado. A mensagem não pode ser publicada.'
            : reviewed.consent ? 'A autorização permite exibir apenas a inicial do remetente.'
              : 'Mensagem privada: não pode ser publicada sem autorização.'}</p>
        <blockquote>{reviewed.body}</blockquote>
        {(!reviewed.consent || reviewed.revokedAt !== null) && <p className="gift-code">Nenhuma ação de publicação disponível para este estado.</p>}
        {changed ? <p>O recado saiu do filtro atual.</p> : <div className="actions"><MessageActions {...ops} run={reviewAction.run}
          pending={ops.pending || Boolean(rows.refreshing)} message={reviewed} /></div>}
      </div>
    </GiftDrawer>}
    {contributions && <GiftDrawer title="Contribuições identificadas" close={() => setContributions(undefined)} trigger={contributions}>
      <GiftReports revision={ops.revision} />
    </GiftDrawer>}
  </>
}

export function GiftsAdmin({ events, ...ops }: Operations & { events: EventOption[] }) {
  const [tab, setTab] = useState(new URLSearchParams(location.search).get('tab') === 'recados' ? 'recados' : 'catalogo')
  useEffect(() => {
    const update = () => setTab(new URLSearchParams(location.search).get('tab') === 'recados' ? 'recados' : 'catalogo')
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [])
  return <div className="gifts-admin">
    <p className="gift-intro">Cadastre dados, imagem e proposta Pix na mesma jornada e organize a ordem visualmente.</p>
    {import.meta.env.MODE === 'demo-local' && <div className="gift-context">
      <div><strong>Evento de demonstração</strong> · Exercite os fluxos com dados fictícios</div>
      <span className="gift-pill" data-state="info">Somente simulação</span>
    </div>}
    <nav className="gift-tabs" aria-label="Áreas de Presentes">
      {[['catalogo', 'Catálogo de presentes'], ['recados', 'Recados aos noivos']].map(([key, label]) =>
        <a key={key} href={key === 'catalogo' ? '/presentes' : '/presentes?tab=recados'} aria-current={key === tab ? 'page' : undefined}
          onClick={event => {
            if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
            event.preventDefault()
            if (key === tab) return
            window.history.pushState(null, '', event.currentTarget.href)
            setTab(key)
          }}>{label}</a>)}
    </nav>
    {tab === 'catalogo' ? <GiftCatalog {...ops} events={events} /> : <GiftMessages {...ops} />}
  </div>
}
