import { useId, useState, type FormEvent } from 'react'
import type { EventOption, Page } from '../../shared/admin'
import { ADMIN_GIFTS_API, IMAGE_MAX_BYTES, IMAGE_MAX_SIDE, PIX_CONFIRMATION, type AdminGift, type GiftAuditRow, type GiftContributionRow, type PixAdmin } from '../../shared/gifts'
import { request } from './api'
import { dateLabel, Pagination, pageSize, QueryFeedback, useQuery } from './components'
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
    const saved = await run(async () => {
      const body = { title: values.get('title'), description: values.get('description'),
        suggestedCents: integerCents(String(values.get('amount'))), sortOrder: Number(values.get('order')) }
      await request(gift ? `/gifts/${gift.id}` : '/gifts', gift ? 'PATCH' : 'POST',
        gift ? { ...body, version: gift.version } : { ...body, eventId: values.get('eventId') })
    }, gift ? 'Presente atualizado.' : 'Presente criado como rascunho.')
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
        <div className="field"><label htmlFor={`${prefix}-amount`}>Valor sugerido (R$)</label>
          <input id={`${prefix}-amount`} name="amount" inputMode="decimal" placeholder="0,00" required maxLength={11}
            defaultValue={gift ? (gift.suggestedCents / 100).toFixed(2).replace('.', ',') : ''} /></div>
        <div className="field"><label htmlFor={`${prefix}-order`}>Ordem do catálogo</label>
          <input id={`${prefix}-order`} name="order" type="number" min={0} max={999999} required defaultValue={gift?.sortOrder ?? 0} /></div>
      </div>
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
      <div className="field"><label htmlFor={`${id}-file`}>Selecionar imagem (PNG, JPEG ou WebP, até 3 MB)</label>
        <input id={`${id}-file`} name="image" type="file" accept="image/png,image/jpeg,image/webp" required /></div>
      <div className="field"><label htmlFor={`${id}-alt`}>Texto alternativo da imagem</label>
        <input id={`${id}-alt`} name="alt" required maxLength={160} defaultValue={gift.alt ?? ''} /></div>
      <button>{gift.mediaId ? 'Substituir imagem' : 'Enviar imagem'}</button>
    </fieldset></form>
    {gift.mediaId && <button disabled={pending} onClick={() => confirm('Remover imagem?', 'A imagem deixará de ser entregue pelo catálogo.', async () => {
      await run(async () => { await request(`/gifts/${gift.id}/image`, 'DELETE', { version: gift.version }) }, 'Imagem removida.')
    })}>Remover imagem</button>}
  </section>
}

function GiftEditor({ gift, ...ops }: Operations & { gift: AdminGift }) {
  const published = Boolean(gift.published)
  return <details className="guest-editor">
    <summary tabIndex={0}>{gift.title} · {gift.deletedAt !== null ? 'Excluído' : published ? 'Publicado' : 'Rascunho'}</summary>
    <p>{money.format(gift.suggestedCents / 100)} · Ordem {gift.sortOrder}</p>
    <p>Código do presente <code>{gift.id}</code></p>
    {gift.deletedAt !== null ? <p>O histórico de declarações deste presente continua disponível no painel.</p> : <>
      <GiftForm key={gift.version} gift={gift} events={[]} pending={ops.pending} run={ops.run} />
      <GiftImage key={`imagem-${gift.version}`} gift={gift} {...ops} />
      <div className="actions">
        <button className="primary" disabled={ops.pending} onClick={() => ops.confirm(published ? 'Despublicar presente?' : 'Publicar presente?',
          published ? 'O presente e sua imagem sairão do catálogo.' : 'O presente e a imagem vinculada ficarão disponíveis no catálogo.', async () => {
            await ops.run(async () => { await request(`/gifts/${gift.id}/publication`, 'POST', { version: gift.version, published: !published }) },
              published ? 'Presente despublicado.' : 'Presente publicado.')
          })}>{published ? 'Despublicar presente' : 'Publicar presente'}</button>
        <button disabled={ops.pending} onClick={() => ops.confirm('Excluir presente?', 'O catálogo ocultará o item e preservará as declarações anteriores.', async () => {
          await ops.run(async () => { await request(`/gifts/${gift.id}/archive`, 'POST', { version: gift.version }) }, 'Presente excluído do catálogo.')
        })}>Excluir presente</button>
      </div>
    </>}
  </details>
}

function PixSettings({ events, revision, pending, run }: { events: EventOption[] } & Operations) {
  const [selected, select] = useState('')
  const eventId = selected || events[0]?.id
  const base = eventId ? `/gifts/pix/${eventId}` : undefined
  const settings = useQuery<PixAdmin>(base, revision)
  const data = settings.data
  const proposal = data?.proposal
  return <section className="panel" aria-labelledby="pix-admin-title">
    <h2 id="pix-admin-title">Configuração Pix</h2>
    {!eventId ? <p>Configuração pendente. Selecione um evento provisionado.</p> : <>
      <p>Uma segunda identidade do Access precisa aprovar a proposta e digitar a mesma chave.</p>
      <div className="field"><label htmlFor="pix-event">Evento da configuração Pix</label>
        <select id="pix-event" value={eventId} onChange={event => select(event.target.value)}>{events.map(event =>
          <option key={event.id} value={event.id}>{dateLabel(event.deadline)} · {event.id}</option>)}</select></div>
      <QueryFeedback {...settings} />
      {data && <>
        <p>{data.current ? `Configuração ${data.current.published ? 'publicada' : 'privada'} · ${data.current.receiver} · ${data.current.city}` : 'Instruções de Pix em preparação.'}</p>
        <form key={`${eventId}-${data.version}-${proposal?.id ?? ''}`} onSubmit={event => {
          event.preventDefault()
          const form = event.currentTarget
          const values = new FormData(form)
          void run(async () => {
            await request(`${base}/proposal`, 'POST', { version: data.version, key: values.get('key'), receiver: values.get('receiver'),
              city: values.get('city'), published: values.has('published'), confirmation: values.get('confirmation') })
            form.reset()
          }, 'Proposta Pix aguarda a segunda identidade.')
        }}><fieldset disabled={pending}>
          <div className="field"><label htmlFor="pix-propose-key">Chave aleatória Pix</label><input id="pix-propose-key" name="key" required maxLength={36} autoComplete="off" spellCheck={false} /></div>
          <div className="field-grid"><div className="field"><label htmlFor="pix-receiver">Recebedor</label><input id="pix-receiver" name="receiver" required maxLength={25} /></div>
            <div className="field"><label htmlFor="pix-city">Cidade</label><input id="pix-city" name="city" required maxLength={15} /></div></div>
          <label className="check"><input name="published" type="checkbox" /> Publicar instruções após aprovação</label>
          <div className="field"><label htmlFor="pix-propose-confirm">Digite {PIX_CONFIRMATION} para propor</label>
            <input id="pix-propose-confirm" name="confirmation" required autoComplete="off" /></div>
          <button>Propor configuração Pix</button>
        </fieldset></form>
        {proposal && <section className="panel">
          <h3>Proposta pendente</h3><p>{proposal.receiver} · {proposal.city} · {proposal.published ? 'Publicar' : 'Manter privada'}</p>
          {proposal.own ? <p>Outra identidade autorizada deve aprovar.</p> : <form key={proposal.id} onSubmit={event => {
            event.preventDefault()
            const form = event.currentTarget
            const values = new FormData(form)
            void run(async () => { await request(`${base}/approval`, 'POST', { proposalId: proposal.id, key: values.get('key'), confirmation: values.get('confirmation') }); form.reset() },
              'Configuração Pix aprovada.')
          }}><fieldset disabled={pending}>
            <div className="field"><label htmlFor="pix-approve-key">Redigite a chave Pix da proposta</label><input id="pix-approve-key" name="key" required maxLength={36} autoComplete="off" spellCheck={false} /></div>
            <div className="field"><label htmlFor="pix-approve-confirm">Digite {PIX_CONFIRMATION} para aprovar</label><input id="pix-approve-confirm" name="confirmation" required autoComplete="off" /></div>
            <button className="primary">Aprovar configuração Pix</button>
          </fieldset></form>}
        </section>}
      </>}
    </>}
  </section>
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
  const catalog = useQuery<Page<AdminGift>>(`/gifts?limit=${pageSize}&offset=${offset}`, ops.revision)
  return <>
    <section className="panel" id="presentes-admin" aria-labelledby="gifts-admin-title">
      <h2 id="gifts-admin-title">Catálogo de presentes</h2>
      <h3>Novo presente</h3>
      {events.length ? <GiftForm events={events} pending={ops.pending} run={ops.run} /> : <p>Configuração de evento pendente.</p>}
      <QueryFeedback {...catalog} />
      {catalog.data && <>
        {catalog.data.items.length === 0 && <p>Nenhum presente no catálogo.</p>}
        {catalog.data.items.map(gift => <GiftEditor key={gift.id} gift={gift} {...ops} />)}
        <Pagination offset={offset} hasMore={catalog.data.hasMore} move={setOffset} />
      </>}
      <button disabled={ops.pending} onClick={() => void ops.run(async () => {
        const result = await (await request('/gifts/media/cleanup', 'POST', {})).json() as { pending: number }
        if (result.pending) throw new Error('media_cleanup_pending')
      }, 'Limpeza de imagens pendentes executada.')}>Repetir limpeza de imagens</button>
    </section>
    <PixSettings events={events} {...ops} />
    <GiftReports revision={ops.revision} />
  </>
}
