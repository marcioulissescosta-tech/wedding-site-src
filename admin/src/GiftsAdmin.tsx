import { useId, useRef, useState, type FormEvent } from 'react'
import type { EventOption, Page } from '../../shared/admin'
import { ADMIN_GIFTS_API, IMAGE_MAX_BYTES, IMAGE_MAX_SIDE, PIX_CONFIRMATION, type AdminGift, type GiftAuditRow, type GiftContributionRow, type PixAdmin } from '../../shared/gifts'
import { messageFor, request } from './api'
import { dateLabel, Dialog, Pagination, pageSize, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'

interface Operations { revision: number; pending: boolean; run: Run; confirm: Confirm }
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

function GiftForm({ gift, events, pending, run }: { gift?: AdminGift; events: EventOption[]; pending: boolean; run: Run }) {
  const prefix = useId()
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    let amount: number | undefined
    try { amount = integerCents(String(values.get('amount'))) } catch { /* The operation reports invalid input. */ }
    const saved = await run(async () => {
      if (amount === undefined) throw new Error('invalid_input')
      const body = { title: values.get('title'), description: values.get('description'),
        suggestedCents: amount, sortOrder: Number(values.get('order')) }
      await request(gift ? `/gifts/${gift.id}` : '/gifts', gift ? 'PATCH' : 'POST',
        gift ? { ...body, version: gift.version } : { ...body, eventId: values.get('eventId') })
    }, gift && amount !== gift.suggestedCents ? 'Valor alterado. O Pix do presente precisa de nova proposta e aprovação.'
      : gift ? 'Presente atualizado.' : 'Presente criado como rascunho.')
    if (saved && !gift) form.reset()
  }
  return <form onSubmit={event => void save(event)}>
    <fieldset disabled={pending}>
      {!gift && <div className="field"><label htmlFor={`${prefix}-event`}>Evento do presente</label>
        <select id={`${prefix}-event`} name="eventId" required><option value="">Selecione um evento</option>
          {events.map(event => <option key={event.id} value={event.id}>{dateLabel(event.deadline)} · {event.id}</option>)}
        </select></div>}
      <div className="field"><label htmlFor={`${prefix}-title`}>Título do presente</label>
        <input id={`${prefix}-title`} name="title" required maxLength={120} defaultValue={gift?.title} /></div>
      <div className="field"><label htmlFor={`${prefix}-description`}>Descrição</label>
        <textarea id={`${prefix}-description`} name="description" required maxLength={1000} rows={3} defaultValue={gift?.description} /></div>
      <div className="field-grid">
        <div className="field"><label htmlFor={`${prefix}-amount`}>Valor fixo (R$)</label>
          <input id={`${prefix}-amount`} name="amount" inputMode="decimal" placeholder="0,00" required maxLength={11}
            defaultValue={gift ? (gift.suggestedCents / 100).toFixed(2).replace('.', ',') : ''} /></div>
        <div className="field"><label htmlFor={`${prefix}-order`}>Ordem do catálogo</label>
          <input id={`${prefix}-order`} name="order" type="number" min={0} max={999999} required defaultValue={gift?.sortOrder ?? 0} /></div>
      </div>
      {gift && <p>Alterar o valor suspende o Pix deste presente e exige nova aprovação.</p>}
      <button className="primary">{gift ? 'Salvar presente' : 'Criar presente'}</button>
    </fieldset>
  </form>
}

function GiftImage({ gift, pending, run, confirm }: { gift: AdminGift } & Pick<Operations, 'pending' | 'run' | 'confirm'>) {
  const id = useId()
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    if (submitter instanceof HTMLButtonElement && submitter.value === 'alt') {
      await run(async () => {
        await request(`/gifts/${gift.id}/image`, 'PATCH', { version: gift.version, alt: fields.get('alt') })
      }, 'Texto alternativo atualizado.')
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
    if (success) form.reset()
  }
  return <section className="gift-admin-image">
    <h4>Imagem do presente</h4>
    {gift.mediaId && <img src={`${ADMIN_GIFTS_API}/${gift.id}/image`} alt={gift.alt ?? ''} />}
    <form onSubmit={event => void upload(event)}><fieldset disabled={pending}>
      <div className="field"><label htmlFor={`${id}-alt`}>Texto alternativo da imagem</label>
        <input id={`${id}-alt`} name="alt" required maxLength={160} defaultValue={gift.alt ?? ''} /></div>
      <div className="field"><label htmlFor={`${id}-file`}>Selecionar imagem (PNG, JPEG ou WebP, até 3 MB)</label>
        <input id={`${id}-file`} name="image" type="file" accept="image/png,image/jpeg,image/webp" required={!gift.mediaId} /></div>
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

function GiftPixPreview({ gift, revision }: { gift: AdminGift; revision: number }) {
  const query = useQuery<PixAdmin>(`/gifts/${gift.id}/pix`, revision)
  const pix = query.data?.current
  if (!query.data) return <QueryFeedback {...query} />
  if (!pix || pix.cents !== gift.suggestedCents) return <p>Pix não configurado</p>
  return <GiftQr key={pix.id} src={`${ADMIN_GIFTS_API}/${gift.id}/pix/qr?version=${pix.version}`} simulation={pix.kind === 'SIMULATION'} />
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

function GiftDetails({ gift, ...ops }: Operations & { gift: AdminGift }) {
  const published = Boolean(gift.published)
  const edit = useRef<HTMLButtonElement>(null)
  const [editing, setEditing] = useState(false)
  const [feedback, setFeedback] = useState<{ text: string; error: boolean }>()
  const runInDialog: Run = (task, success) => {
    setFeedback(undefined)
    return ops.run(async () => {
      try {
        await task()
        setFeedback({ text: success, error: false })
      } catch (error) {
        setFeedback({ text: messageFor(error), error: true })
        throw error
      }
    }, success)
  }
  return <div className="group-expanded">
    <dl className="gift-details">
      <dt>Código do presente</dt><dd><code>{gift.id}</code></dd>
      <dt>Descrição do presente</dt><dd className="gift-description">{gift.description}</dd>
      <dt>Imagem do presente</dt><dd>{gift.mediaId
        ? <img key={gift.mediaId} src={`${ADMIN_GIFTS_API}/${gift.id}/image`} alt={gift.alt ?? ''} />
        : 'Sem imagem'}</dd>
      <dt>Texto alternativo da imagem</dt><dd>{gift.alt ?? 'Sem texto alternativo'}</dd>
    </dl>
    {gift.deletedAt !== null ? <p>O histórico de declarações deste presente continua disponível no painel.</p> : <>
      <GiftPixPreview gift={gift} revision={ops.revision} />
      <div className="actions">
        <button ref={edit} type="button" disabled={ops.pending} onClick={() => { setFeedback(undefined); setEditing(true) }}>Editar presente</button>
        <button type="button" disabled={ops.pending} onClick={() => ops.confirm('Excluir presente?', 'O catálogo ocultará o item e preservará as declarações anteriores.', async () => {
          await ops.run(async () => { await request(`/gifts/${gift.id}/archive`, 'POST', { version: gift.version }) }, 'Presente excluído do catálogo.')
        })}>Excluir presente</button>
        <button type="button" className="primary" disabled={ops.pending} onClick={() => ops.confirm(published ? 'Despublicar presente?' : 'Publicar presente?',
          published ? 'O presente e sua imagem sairão do catálogo.' : 'O presente e a imagem vinculada ficarão disponíveis no catálogo.', async () => {
            await ops.run(async () => { await request(`/gifts/${gift.id}/publication`, 'POST', { version: gift.version, published: !published }) },
              published ? 'Presente despublicado.' : 'Presente publicado.')
          })}>{published ? 'Despublicar presente' : 'Publicar presente'}</button>
      </div>
      {editing && <Dialog title="Editar presente" close={() => setEditing(false)} busy={ops.pending} returnFocus={edit.current}>
        {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
        <GiftForm gift={gift} events={[]} pending={ops.pending} run={runInDialog} />
        <GiftImage key={gift.mediaId} gift={gift} {...ops} run={runInDialog} />
        <PixSettings gift={gift} {...ops} run={runInDialog} />
        <div className="actions"><button type="button" disabled={ops.pending} onClick={() => setEditing(false)}>Fechar edição</button></div>
      </Dialog>}
    </>}
  </div>
}

const pixKinds = { SIMULATION: 'Simulação local', EMV: 'BR Code EMV', BANK_LINK_WITH_VERIFIABLE_QR: 'Link de banco com QR' }

function PixSettings({ gift, revision, pending, run, confirm }: { gift: AdminGift } & Operations) {
  const [open, setOpen] = useState(false)
  const [link, setLink] = useState(false)
  const base = `/gifts/${gift.id}/pix`
  const query = useQuery<PixAdmin>(open ? base : undefined, revision)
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
    }, step === 'proposal' ? 'Proposta Pix aguarda a segunda identidade.' : 'Configuração Pix aprovada e publicada.')
  }

  return <details className="guest-editor" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Configuração Pix do presente</summary>
    {open && <section aria-label="Configuração Pix">
      <p>Valor fixo {money.format(gift.suggestedCents / 100)}. Confira o destino e o valor antes de autorizar outra cobrança.</p>
      <QueryFeedback {...query} />
      {data && <>
        <p>{data.current ? `${gift.published ? 'Pix publicado' : 'Pix oculto no catálogo'} · ${pixKinds[data.current.kind]} · ${data.current.receiver}`
          : data.last?.state === 'SUSPENDED' ? 'Pix suspenso. Envie uma nova proposta para o valor atual.'
            : data.last?.state === 'REVOKED' ? 'Pix revogado.' : proposal ? 'Pix aguardando aprovação.' : 'Pix não configurado.'}</p>
        {data.simulation
          ? <p><strong>SIMULAÇÃO — NÃO REALIZAR PAGAMENTO</strong></p>
          : <p>O BR Code é conferido localmente. A confirmação de emissão e a verificação de links pelo banco aguardam integração.</p>}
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
        {proposal && <section className="panel">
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
        {(data.current || proposal) && <button disabled={busy} onClick={() => confirm('Revogar Pix deste presente?',
          'A configuração publicada e a proposta pendente deste presente perderão efeito.', async () => {
            await run(async () => { await request(base + '/revoke', 'POST', { version: data.version, confirmation: PIX_CONFIRMATION }) }, 'Pix revogado.')
          })}>Revogar Pix</button>}
      </>}
    </section>}
  </details>
}

function GiftReports({ revision }: { revision: number }) {
  const [mode, setMode] = useState('')
  const [gift, setGift] = useState('')
  const [giftFilter, setGiftFilter] = useState('')
  const [offset, setOffset] = useState(0)
  const [auditOffset, setAuditOffset] = useState(0)
  const rows = useQuery<Page<GiftContributionRow>>(`/gifts/contributions?limit=${pageSize}&offset=${offset}${mode ? `&mode=${mode}` : ''}${giftFilter ? `&giftId=${encodeURIComponent(giftFilter)}` : ''}`, revision)
  const audit = useQuery<Page<GiftAuditRow>>(`/gifts/audit?limit=${pageSize}&offset=${auditOffset}`, revision)
  return <>
    <section className="panel" aria-labelledby="gift-report-title"><h2 id="gift-report-title">Declarações de contribuição</h2>
      <p>Estes registros são declarações identificadas. O recebimento do Pix não foi confirmado pelo sistema.</p>
      <form onSubmit={event => { event.preventDefault(); setOffset(0); setGiftFilter(gift.trim()) }}>
        <div className="field-grid">
          <div className="field"><label htmlFor="gift-report-id">Código do presente</label><input id="gift-report-id" value={gift} maxLength={36} onChange={event => setGift(event.target.value)} /></div>
          <div className="field"><label htmlFor="gift-report-mode">Tipo de identificação</label><select id="gift-report-mode" value={mode} onChange={event => { setOffset(0); setMode(event.target.value) }}>
            <option value="">Todos</option><option value="FREE">Nome informado</option><option value="INVITED">Grupo com convite</option>
          </select></div>
        </div><button>Filtrar declarações</button>
      </form>
      <QueryFeedback {...rows} />
      {rows.data && <>
        {rows.data.items.length === 0 && <p>Nenhuma declaração nesse filtro.</p>}
        <ul className="cards">{rows.data.items.map(row => <li key={row.id}><h3>{row.title}</h3><p>{row.senderName}</p>
          <p>{row.mode === 'FREE' ? 'Nome informado' : 'Grupo com convite'} · Declarado · {dateLabel(row.declaredAt)}</p></li>)}</ul>
        <Pagination offset={offset} hasMore={rows.data.hasMore} move={setOffset} />
      </>}
    </section>
    <section className="panel" aria-labelledby="gift-audit-title"><h2 id="gift-audit-title">Auditoria de presentes e Pix</h2><QueryFeedback {...audit} />
      {audit.data && <>
        {audit.data.items.length === 0 && <p>Sem eventos de auditoria.</p>}
        <ul className="cards">{audit.data.items.map(entry => <li key={entry.id}><h3>{entry.action}</h3>
          <p>{entry.result} · {dateLabel(entry.occurredAt)}</p><p>Ator {entry.actor.slice(0, 16)} · Alvo {entry.targetId}</p></li>)}</ul>
        <Pagination offset={auditOffset} hasMore={audit.data.hasMore} move={setAuditOffset} />
      </>}
    </section>
  </>
}

export function GiftsAdmin({ events, ...ops }: Operations & { events: EventOption[] }) {
  const [offset, setOffset] = useState(0)
  const [selected, setSelected] = useState('')
  const catalog = useQuery<Page<AdminGift>>(`/gifts?limit=${pageSize}&offset=${offset}`, ops.revision)
  return <>
    <section className="panel" id="presentes-admin" aria-labelledby="gifts-admin-title">
      <h2 id="gifts-admin-title">Catálogo de presentes</h2>
      <h3>Novo presente</h3>
      {events.length ? <GiftForm events={events} pending={ops.pending} run={ops.run} /> : <p>Configuração de evento pendente.</p>}
      <p>O total em Comprados conta as declarações de contribuição registradas. O painel não verifica o recebimento do Pix.</p>
      <QueryFeedback {...catalog} />
      {catalog.data && <>
        {catalog.data.items.length === 0 && <p>Nenhum presente no catálogo.</p>}
        <ul className="admin-rows">{catalog.data.items.map(gift => {
          const expanded = selected === gift.id
          const panelId = `gift-${gift.id}`
          return <li key={gift.id}>
            <button type="button" className="group-toggle" aria-expanded={expanded} aria-controls={panelId}
              aria-label={`${expanded ? 'Recolher' : 'Abrir'} presente ${gift.title}`} aria-describedby={`${panelId}-summary`}
              onClick={event => { event.currentTarget.focus(); setSelected(expanded ? '' : gift.id) }}>
              <strong>{gift.title}</strong>
              <span id={`${panelId}-summary`}>Valor {money.format(gift.suggestedCents / 100)} - Ordem {gift.sortOrder} - Comprados {gift.declarationCount}</span>
            </button>
            <div id={panelId} hidden={!expanded}>{expanded && <GiftDetails gift={gift} {...ops} pending={ops.pending || Boolean(catalog.refreshing)} />}</div>
          </li>
        })}</ul>
        <Pagination offset={offset} hasMore={catalog.data.hasMore} move={next => { setSelected(''); setOffset(next) }} />
      </>}
      <button disabled={ops.pending} onClick={() => void ops.run(async () => {
        const result = await (await request('/gifts/media/cleanup', 'POST', {})).json() as { pending: number }
        if (result.pending) throw new Error('media_cleanup_pending')
      }, 'Limpeza de imagens pendentes executada.')}>Repetir limpeza de imagens</button>
    </section>
    <GiftReports revision={ops.revision} />
  </>
}
