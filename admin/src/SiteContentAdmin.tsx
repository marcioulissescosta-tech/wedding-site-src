import { useEffect, useId, useState, type ReactNode } from 'react'
import type { EventOption, Page } from '../../shared/admin'
import { ADMIN_CONTENT_API, contentLimits as limits, contentSections, defaultContent, eventDate, sectionNames, type ContentDraft, type ContentPreview,
  type ContentSection, type ContentSelection, type ContentState, type FaqContent, type HomeContent,
  type LodgingContent, type StoryContent, type EventContent, type PlaylistContent, type DressCodeContent } from '../../shared/siteContent'
import { EventExtraContent } from '../../src/EventExtras'
import { EventInformation, FaqItems, LodgingItems, StoryBlocks } from '../../src/SiteContentViews'
import { get, request } from './api'
import { dateLabel, pageSize, Pagination, QueryFeedback, useQuery } from './components'
import type { Confirm, Run } from './forms'
import { normalizedImage } from './normalize-image'

type Operations = { revision: number; pending: boolean; run: Run; confirm: Confirm }

function Field({ label, value, max, multi = false, set }: { label: string; value: string; max: number; multi?: boolean; set: (value: string) => void }) {
  const id = useId()
  return <div className="field"><label htmlFor={id}>{label}</label>
    {multi ? <textarea id={id} rows={3} maxLength={max} value={value} onChange={event => set(event.target.value)} />
      : <input id={id} maxLength={max} value={value} onChange={event => set(event.target.value)} />}
  </div>
}

function Rows<T>({ items, label, maximum, blank, update, children, keyFor, confirmRemove }: {
  items: T[]; label: string; maximum: number; blank: () => T; update: (items: T[]) => void
  children: (item: T, change: (item: T) => void) => ReactNode
  keyFor?: (item: T) => string; confirmRemove?: (item: T, remove: () => void) => void
}) {
  function move(from: number, to: number) {
    const next = [...items]
    const [row] = next.splice(from, 1)
    next.splice(to, 0, row)
    update(next)
  }
  const name = label.toLowerCase()
  return <>
    {items.map((row, index) => <fieldset className="editorial-row" key={keyFor?.(row) ?? index}>
      <legend>{label} {index + 1}</legend>
      {children(row, next => update(items.map((item, position) => index === position ? next : item)))}
      <div className="actions">
        <button type="button" disabled={index === 0} onClick={() => move(index, index - 1)}>Subir {name}</button>
        <button type="button" disabled={index + 1 >= items.length} onClick={() => move(index, index + 1)}>Descer {name}</button>
        <button type="button" onClick={() => {
          const remove = () => update(items.filter((_, position) => position !== index))
          if (confirmRemove) confirmRemove(row, remove)
          else remove()
        }}>Remover {name}</button>
      </div>
    </fieldset>)}
    <button type="button" disabled={items.length >= maximum} onClick={() => update([...items, blank()])}>Adicionar {name}</button>
  </>
}

function CatalogFields<Group extends { id: string; title: string }, Item extends { id: string }>({
  groups, update, createGroup, createItem, itemsIn, withItems, itemLabel, groupNotes, itemFields, confirm,
}: {
  groups: Group[]; update: (groups: Group[]) => void; createGroup: () => Group; createItem: () => Item
  itemsIn: (group: Group) => Item[]; withItems: (group: Group, items: Item[]) => Group; itemLabel: string
  groupNotes?: (group: Group, edit: (next: Group) => void) => ReactNode
  itemFields: (item: Item, edit: (next: Item) => void) => ReactNode; confirm: Confirm
}) {
  const keyFor = ({ id }: { id: string }) => id
  return <Rows items={groups} label="Seção" maximum={limits.extraSections} blank={createGroup} update={update} keyFor={keyFor}
    confirmRemove={(group, remove) => {
      if (!itemsIn(group).length) remove()
      else confirm('Remover seção e seus itens?', 'A remoção será aplicada ao rascunho. A publicação atual continua disponível.', async () => remove())
    }}>
    {(group, editGroup) => <>
      <Field label="Título da seção" value={group.title} max={limits.short} set={title => editGroup({ ...group, title })} />
      {groupNotes?.(group, editGroup)}
      <Rows items={itemsIn(group)} label={itemLabel} maximum={limits.extraItems} blank={createItem} keyFor={keyFor}
        update={items => editGroup(withItems(group, items))}>
        {(item, editItem) => <>
          {itemFields(item, editItem)}
          {groups.length > 1 && <label className="field">Mover {itemLabel.toLowerCase()} para outra seção
            <select value="" onChange={event => {
              const target = event.target.value
              if (!target) return
              update(groups.map(row => row.id === target ? withItems(row, [...itemsIn(row), item])
                : row.id === group.id ? withItems(row, itemsIn(row).filter(candidate => candidate.id !== item.id)) : row))
            }}>
              <option value="">Escolher seção</option>
              {groups.map((row, index) => row.id !== group.id && <option key={row.id} value={row.id}
                disabled={itemsIn(row).length >= limits.extraItems}>{index + 1}. {row.title || 'Seção sem título'}</option>)}
            </select></label>}
        </>}
      </Rows>
    </>}
  </Rows>
}

function Fields({ path, section, state, draft, update, ops }: {
  path: string; section: ContentSection; state: ContentState; draft: ContentDraft; update: (value: ContentDraft) => void; ops: Operations
}) {
  const { confirm } = ops
  switch (section) {
    case 'home': {
      const value = draft as HomeContent
      return <>
        <Field label="Chamada" value={value.headline} max={limits.short} set={headline => update({ ...value, headline })} />
        <Field label="Boas-vindas" value={value.welcome} max={limits.short} set={welcome => update({ ...value, welcome })} />
        <Field label="Introdução" value={value.introduction} max={limits.introduction} multi set={introduction => update({ ...value, introduction })} />
        <label className="field">Foto principal da Home<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
          const image = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (!image) return
          void ops.run(async () => {
            const body = await normalizedImage(image)
            const response = await fetch('/api/admin' + path + '/media', { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body,
              mode: 'same-origin', credentials: 'same-origin', redirect: 'error', referrerPolicy: 'origin', cache: 'no-store' })
            if (!response.ok) throw new Error((await response.json() as { error: string }).error)
            const { id } = await response.json() as { id: string }
            update({ ...value, hero: { id, alt: '', approvedForPublicUse: false } })
          }, 'Foto recebida. Salve o rascunho para incluí-la na prévia.')
        }} /></label>
        {value.hero && <>
          <Field label="Texto alternativo da foto principal" value={value.hero.alt} max={160}
            set={alt => update({ ...value, hero: { ...value.hero!, alt } })} />
          <label className="check"><input type="checkbox" checked={value.hero.approvedForPublicUse}
            onChange={event => update({ ...value, hero: { ...value.hero!, approvedForPublicUse: event.target.checked } })} />
            Confirmo que tenho autorização das pessoas retratadas para publicar esta foto na Home aberta a visitantes.</label>
          <button type="button" onClick={() => update({
            headline: value.headline, welcome: value.welcome, introduction: value.introduction,
          })}>Retirar foto do rascunho</button>
        </>}
      </>
    }
    case 'story': return <Rows items={(draft as StoryContent).blocks} label="Bloco" maximum={limits.story}
      blank={() => ({ title: '', body: '' })} update={blocks => update({ blocks })}>
      {(row, edit) => <>
        <Field label="Título do bloco" value={row.title} max={limits.short} set={title => edit({ ...row, title })} />
        <Field label="Texto da história" value={row.body} max={limits.body} multi set={body => edit({ ...row, body })} />
      </>}
    </Rows>
    case 'event': {
      const value = draft as EventContent
      return <>
        <p>Data operacional em D1 · {state.eventAt === null ? 'A definir' : `${eventDate(state.eventAt, state.timeZone)} (${state.timeZone})`}</p>
        <p>{state.detailsEnabled ? 'A aprovação dos detalhes exige local, endereço, data operacional e fuso válidos.'
          : 'Publicação de data, local e mapa bloqueada enquanto a DEC-010 estiver pendente. Local e endereço podem ser guardados em rascunho.'}</p>
        <Field label="Aviso do evento" value={value.notice} max={limits.introduction} multi set={notice => update({ ...value, notice })} />
        <Field label="Instruções gerais" value={value.instructions} max={limits.body} multi set={instructions => update({ ...value, instructions })} />
        <Field label="Nome do local" value={value.venue} max={limits.short} set={venue => update({ ...value, venue })} />
        <Field label="Endereço completo" value={value.address} max={limits.address} set={address => update({ ...value, address })} />
        <label className="check"><input type="checkbox" checked={value.map} onChange={event => update({ ...value, map: event.target.checked })} />
          Incluir link externo para o endereço revisado no mapa</label>
      </>
    }
    case 'lodging': return <Rows<LodgingContent['items'][number]> items={(draft as LodgingContent).items} label="Orientação" maximum={limits.lodging}
      blank={() => ({ kind: 'LODGING', title: '', body: '', url: '' })} update={items => update({ items })}>
      {(row, edit) => <>
        <label>Tipo de orientação <select value={row.kind} onChange={event => edit({ ...row, kind: event.target.value as typeof row.kind })}>
          <option value="LODGING">Hospedagem</option><option value="TRANSPORT">Transporte</option>
        </select></label>
        <Field label="Título da orientação" value={row.title} max={limits.short} set={title => edit({ ...row, title })} />
        <Field label="Texto da orientação" value={row.body} max={limits.body} multi set={body => edit({ ...row, body })} />
        <Field label="Site externo HTTPS (página inicial)" value={row.url} max={limits.origin} set={url => edit({ ...row, url })} />
      </>}
    </Rows>
    case 'faq': return <Rows items={(draft as FaqContent).items} label="Pergunta" maximum={limits.faq}
      blank={() => ({ question: '', answer: '' })} update={items => update({ items })}>
      {(row, edit) => <>
        <Field label="Pergunta do FAQ" value={row.question} max={limits.address} set={question => edit({ ...row, question })} />
        <Field label="Resposta do FAQ" value={row.answer} max={limits.body} multi set={answer => edit({ ...row, answer })} />
      </>}
    </Rows>
    case 'playlist': return <CatalogFields groups={(draft as PlaylistContent).sections} update={sections => update({ sections })}
      createGroup={() => ({ id: crypto.randomUUID(), title: '', tracks: [] })}
      createItem={() => ({ id: crypto.randomUUID(), title: '', artist: '' })}
      itemsIn={group => group.tracks} withItems={(group, tracks) => ({ ...group, tracks })} itemLabel="Faixa" confirm={confirm}
      itemFields={(track, edit) => <>
        <Field label="Título da música" value={track.title} max={limits.short} set={title => edit({ ...track, title })} />
        <Field label="Artista ou intérprete" value={track.artist} max={limits.short} set={artist => edit({ ...track, artist })} />
      </>} />
    case 'dress-code': return <CatalogFields groups={(draft as DressCodeContent).sections} update={sections => update({ sections })}
      createGroup={() => ({ id: crypto.randomUUID(), title: '', note: '', colors: [] })}
      createItem={() => ({ id: crypto.randomUUID(), name: '', note: '' })}
      itemsIn={group => group.colors} withItems={(group, colors) => ({ ...group, colors })} itemLabel="Cor" confirm={confirm}
      groupNotes={(group, edit) => <Field label="Orientação da seção (opcional)" value={group.note} max={limits.extraNote} multi
        set={note => edit({ ...group, note })} />}
      itemFields={(color, edit) => <>
        <Field label="Nome da cor" value={color.name} max={limits.short} set={name => edit({ ...color, name })} />
        <Field label="Observação da cor (opcional)" value={color.note} max={limits.extraNote} multi set={note => edit({ ...color, note })} />
      </>} />
  }
}

function Preview({ section, preview, path }: { section: ContentSection; preview: ContentPreview; path: string }) {
  const draft = preview.draft
  const render = {
    home: () => {
      const home = draft as HomeContent
      return <><p>{home.headline}</p><p>{home.welcome}</p><p className="editorial-text">{home.introduction}</p>
        {home.hero && <img className="admin-home-photo" src={`${ADMIN_CONTENT_API}/${path.split('/')[2]}/home/media/${home.hero.id}`}
          alt={home.hero.alt || 'Foto do rascunho sem texto alternativo'} />}</>
    },
    story: () => <StoryBlocks content={draft as StoryContent} />,
    event: () => <><p className="editorial-text">{preview.eventPreview?.notice}</p><EventInformation content={preview.eventPreview ?? undefined} /></>,
    lodging: () => <LodgingItems content={draft as LodgingContent} />,
    faq: () => <FaqItems content={draft as FaqContent} />,
    playlist: () => <EventExtraContent section="playlist" content={draft as PlaylistContent} />,
    'dress-code': () => <EventExtraContent section="dress-code" content={draft as DressCodeContent} />,
  }
  return <section className="panel" aria-label="Prévia do rascunho"><h3>Prévia do rascunho · versão {preview.revision}</h3>{render[section]()}</section>
}

function Editor({ path, section, state, ops, dirty, mark }: {
  path: string; section: ContentSection; state: ContentState; ops: Operations; dirty: boolean; mark: (value: boolean) => void
}) {
  const [draft, edit] = useState(state.draft ?? defaultContent[section])
  const [baseRevision, setBaseRevision] = useState(state.revision)
  const [preview, show] = useState<ContentPreview>()
  if (!dirty && baseRevision !== state.revision) {
    setBaseRevision(state.revision)
    edit(state.draft ?? defaultContent[section])
    show(undefined)
  }
  const hero = section === 'home' ? (draft as HomeContent).hero : undefined
  const heroUnapproved = Boolean(hero && (!hero.approvedForPublicUse || !hero.alt.trim()))
  function publish() {
    if (dirty || !preview || preview.revision !== state.revision) return
    ops.confirm('Aprovar e publicar o rascunho?', 'Confira as informações e os destinos dos links. A versão revisada substituirá a atual quando este evento estiver selecionado para o site.', async () => {
      await ops.run(async () => { await request(path + '/publish', 'POST', { revision: preview.revision, approve: true }) }, 'Versão aprovada e publicada.')
    })
  }
  function withdraw(remove: boolean) {
    ops.confirm(remove ? 'Retirar conteúdo da seção?' : 'Despublicar a seção?',
      remove ? 'O rascunho e a publicação serão removidos da seção.' : 'A publicação sairá do site e o rascunho ficará disponível no painel.',
      async () => { await ops.run(async () => { await request(remove ? path : path + '/unpublish', remove ? 'DELETE' : 'POST', { revision: state.revision }) },
        remove ? 'Conteúdo retirado.' : 'Seção despublicada.') })
  }
  return <>
    <p>{state.publishedRevision === null ? 'Sem versão pública' : `Versão publicada ${state.publishedRevision} · ${dateLabel(state.publishedAt!)}`}</p>
    {state.draft && <p>Rascunho disponível · revisão {state.revision}</p>}
    {dirty && <p role="status">Há alterações ainda sem salvar.</p>}
    <form onSubmit={event => {
      event.preventDefault()
      void ops.run(async () => { await request(path, 'PATCH', { revision: baseRevision, draft }); mark(false) }, 'Rascunho salvo.')
    }}><fieldset disabled={ops.pending}>
      <legend>Rascunho de {sectionNames[section].toLowerCase()}</legend>
      <Fields path={path} section={section} state={state} draft={draft} ops={ops} update={next => { edit(next); mark(true); show(undefined) }} />
      <button className="primary" disabled={!dirty}>Salvar rascunho</button>
    </fieldset></form>
    <div className="actions">
      <button disabled={!state.draft || dirty || ops.pending} onClick={() => void ops.run(async () => {
        show(await get<ContentPreview>(`${path}/preview?revision=${state.revision}`))
      }, 'Prévia carregada.')}>Pré-visualizar rascunho</button>
      <button disabled={!preview || dirty || ops.pending || heroUnapproved} onClick={publish}>Aprovar e publicar</button>
      <button disabled={state.publishedRevision === null || dirty || ops.pending} onClick={() => withdraw(false)}>Despublicar seção</button>
      <button disabled={!state.draft || dirty || ops.pending} onClick={() => withdraw(true)}>Retirar conteúdo</button>
    </div>
    {heroUnapproved && <p>Para publicar a foto, informe o texto alternativo e confirme a autorização de uso público.</p>}
    {preview && <Preview section={section} preview={preview} path={path} />}
  </>
}

function ContentAudit({ event, revision }: { event: string; revision: number }) {
  const [open, setOpen] = useState(false)
  const [offset, move] = useState(0)
  const audit = useQuery<Page<{ id: number; section: ContentSection | null; action: string; actor: string; occurredAt: number; revision: number; result: string }>>(
    open ? `/content/${event}/audit?limit=${pageSize}&offset=${offset}` : undefined, revision)
  return <details onToggle={toggle => setOpen(toggle.currentTarget.open)}>
    <summary>Auditoria de conteúdo</summary>
    {open && <QueryFeedback {...audit} />}
    {audit.data && <>
      <ul className="cards">{audit.data.items.map(row => <li key={row.id}>
        <strong>{row.action} · {row.section ? sectionNames[row.section] : 'Seleção do evento'}</strong>
        <p>{row.result} · revisão {row.revision} · {dateLabel(row.occurredAt)}</p>
        <p>Ator {row.actor.slice(0, 16)}</p>
      </li>)}</ul>
      <Pagination offset={offset} hasMore={audit.data.hasMore} move={move} />
    </>}
  </details>
}

export function SiteContentAdmin({ events, dirty, mark, ...ops }: Operations & {
  events: EventOption[]; dirty: boolean; mark: (value: boolean) => void
}) {
  const [eventChoice, choose] = useState('')
  const [section, setSection] = useState<ContentSection>('home')
  const [editorVersion, resetEditor] = useState(0)
  const event = eventChoice || events[0]?.id
  const path = event ? `/content/${event}/${section}` : undefined
  const state = useQuery<ContentState>(path, ops.revision)
  const selection = useQuery<ContentSelection>('/content/selection', ops.revision)
  const selected = selection.data?.eventId === event
  useEffect(() => {
    if (!dirty) return
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [dirty])
  function changeEditor(next: () => void) {
    if (!dirty) next()
    else ops.confirm('Descartar alterações sem salvar?', 'As alterações locais deste rascunho serão descartadas.', async () => {
      mark(false)
      next()
    })
  }
  return <section id="conteudo-admin" className="panel" aria-labelledby="site-content-admin-title">
    <h2 id="site-content-admin-title">Conteúdo do site</h2>
    {!event ? <p>Configure um evento para editar o conteúdo do site.</p> : <>
      <div className="field"><label htmlFor="site-content-event">Evento do conteúdo</label>
        <select id="site-content-event" value={event} disabled={ops.pending} onChange={change => {
          const value = change.target.value
          changeEditor(() => choose(value))
        }}>
          {events.map(item => <option key={item.id} value={item.id}>{item.id}</option>)}
        </select></div>
      <QueryFeedback {...selection} />
      {selection.data && <>
        <p>{selected ? 'Este é o evento selecionado para o site público.' : 'O site apresenta as publicações do evento selecionado para exibição.'}</p>
        <button disabled={selected || ops.pending} onClick={() => ops.confirm('Selecionar este evento para o site?',
          'O site passará a exibir somente as versões aprovadas do evento selecionado.',
          async () => { await ops.run(async () => {
            await request('/content/selection', 'POST', { eventId: event, revision: selection.data?.revision, approve: true })
          }, 'Evento selecionado para o site público.') })}>Selecionar evento para o site</button>
      </>}
      <div className="field"><label htmlFor="site-content-section">Seção do site</label>
        <select id="site-content-section" value={section} disabled={ops.pending} onChange={change => {
          const value = change.target.value as ContentSection
          changeEditor(() => setSection(value))
        }}>
          {contentSections.map(item => <option key={item} value={item}>{sectionNames[item]}</option>)}
        </select></div>
      <QueryFeedback {...state} />
      {path && state.data && <>
        {dirty && <button type="button" disabled={ops.pending} onClick={() => changeEditor(() => resetEditor(value => value + 1))}>Descartar alterações</button>}
        <Editor key={`${path}-${editorVersion}`} path={path} section={section}
          state={state.data} ops={{ ...ops, pending: ops.pending || Boolean(state.refreshing) }} dirty={dirty} mark={mark} />
      </>}
      <ContentAudit key={event} event={event} revision={ops.revision} />
    </>}
  </section>
}
