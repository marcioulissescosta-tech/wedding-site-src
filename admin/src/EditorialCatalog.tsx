import { useId, useState, type ReactNode } from 'react'
import { contentLimits as limits, sectionNames, type EventExtraSection } from '../../shared/siteContent'
import { DressSwatches } from '../../src/EventExtras'
import { Dialog } from './components'
import type { Confirm } from './forms'

export type CatalogItem = { id: string; title: string; detail: string; swatches?: string[] }
export type CatalogGroup = { id: string; title: string; note?: string; items: CatalogItem[] }
type Edit = { groupId: string; item?: CatalogItem } | { group?: CatalogGroup }
const pageLimit = 12
const itemCapacity = (section: EventExtraSection) => section === 'playlist' ? limits.playlistTracks : limits.dressColors

function move<T>(rows: T[], index: number, delta: number) {
  const next = [...rows]
  const target = index + delta
  if (target >= 0 && target < next.length) [next[index], next[target]] = [next[target], next[index]]
  return next
}

export function EditorialCatalog({ section, groups, update, dirty, pending, confirm, status, topActions, bottomActions }: {
  section: EventExtraSection; groups: CatalogGroup[]; update: (groups: CatalogGroup[]) => void
  dirty: boolean; pending: boolean; confirm: Confirm
  status: ReactNode; topActions: ReactNode; bottomActions: ReactNode
}) {
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [editor, edit] = useState<Edit>()
  const [trigger, setTrigger] = useState<HTMLElement>()
  const playlist = section === 'playlist'
  const itemName = playlist ? 'música' : 'cor'
  const detailName = playlist ? 'Artista' : 'Observação'
  const focused = groups.find(group => group.id === filter)
  const itemLimit = itemCapacity(section)
  const all = groups.flatMap(group => group.items.map((item, index) => ({ group, item, index })))
  const needle = search.trim().toLocaleLowerCase()
  const matching = all.filter(({ group, item }) => (!focused || group.id === focused.id) &&
    (item.title + ' ' + item.detail).toLocaleLowerCase().includes(needle))
  const shownPage = Math.min(page, Math.max(0, Math.ceil(matching.length / pageLimit) - 1))
  const first = shownPage * pageLimit
  const rows = matching.slice(first, first + pageLimit)

  function select(id: string) { setFilter(id); setPage(0) }
  function open(next: Edit, source: HTMLElement) { setTrigger(source); edit(next) }
  function saveGroup(group: CatalogGroup) {
    update(groups.some(row => row.id === group.id)
      ? groups.map(row => row.id === group.id ? group : row)
      : [...groups, group])
    select(group.id)
    edit(undefined)
  }
  function saveItem(item: CatalogItem, target: string, source: string) {
    update(groups.map(group => {
      if (group.id === target) return { ...group, items: group.items.some(row => row.id === item.id)
        ? group.items.map(row => row.id === item.id ? item : row) : [...group.items, item] }
      return group.id === source ? { ...group, items: group.items.filter(row => row.id !== item.id) } : group
    }))
    if (filter) select(target)
    edit(undefined)
  }
  function changeItems(group: CatalogGroup, items: CatalogItem[]) {
    update(groups.map(row => row.id === group.id ? { ...group, items } : row))
  }
  return <section className="editorial-catalog" aria-label={sectionNames[section]}>
    <div className="editorial-title">
      <div><p className="editorial-muted">Gerenciar conteúdo editorial</p><h2>{sectionNames[section]}</h2>
        <p className="editorial-muted">{playlist ? 'Organize músicas por seções, sem formulários repetidos.' : 'Organize cores e orientações por seções.'}</p></div>
      <div className="editorial-buttons">{topActions}</div>
    </div>
    <div className="editorial-context">{status}</div>
    <div className="editorial-stats">
      <div><strong>{groups.length}</strong><small>Seções</small></div>
      <div><strong>{all.length}</strong><small>{playlist ? 'Músicas' : 'Cores'}</small></div>
      <div><strong>{dirty ? 'Não salvo' : 'Salvo'}</strong><small>Estado do rascunho</small></div>
    </div>
    <section className="editorial-surface" aria-label={playlist ? 'Músicas da playlist' : 'Cores e orientações'}>
      <div className="editorial-surface-head">
        <div><h3>{playlist ? 'Músicas da playlist' : 'Cores e orientações'}</h3><p className="editorial-muted">Busca e ações para os itens do rascunho.</p></div>
        <button type="button" className="primary" disabled={pending || !groups.some(group => group.items.length < itemLimit)}
          onClick={event => {
            const target = focused?.items.length === itemLimit ? undefined : focused
            const available = target ?? groups.find(group => group.items.length < itemLimit)
            if (available) open({ groupId: available.id }, event.currentTarget)
          }}>+ Adicionar {itemName}</button>
      </div>
      <details className="editorial-groups">
        <summary>Gerenciar seções</summary>
        <div className="editorial-section-head">
          <button type="button" disabled={pending || groups.length >= limits.extraSections} onClick={event => open({}, event.currentTarget)}>Adicionar seção</button>
        </div>
        <div className="editorial-strip" role="group" aria-label="Seções do catálogo">
          <button type="button" aria-pressed={!focused} onClick={() => select('')}>Todas<small>{all.length}</small></button>
          {groups.map(group => <button key={group.id} type="button" aria-pressed={group.id === filter} onClick={() => select(group.id)}>
            {group.title}<small>{group.items.length}</small></button>)}
        </div>
        {focused && <div className="editorial-section-meta">
          <strong>{focused.title}</strong>
          <div className="editorial-buttons">
            <button type="button" disabled={pending} onClick={event => open({ group: focused }, event.currentTarget)}>Editar seção</button>
            <button type="button" disabled={pending || groups[0] === focused} onClick={() => update(move(groups, groups.indexOf(focused), -1))}>Subir seção</button>
            <button type="button" disabled={pending || groups.at(-1) === focused} onClick={() => update(move(groups, groups.indexOf(focused), 1))}>Descer seção</button>
            <button type="button" className="editorial-danger" disabled={pending} onClick={() => confirm(
              focused.items.length ? 'Remover seção e seus itens?' : 'Remover seção?',
              'A alteração afeta apenas o rascunho. A publicação atual continua disponível.',
              async () => { update(groups.filter(group => group.id !== focused.id)); select('') },
            )}>Remover seção</button>
          </div>
        </div>}
      </details>
      <div className="editorial-tools">
        <input type="search" aria-label="Buscar itens" placeholder={`Buscar por ${itemName} ou ${detailName.toLowerCase()}`} value={search}
          onChange={event => { setSearch(event.target.value); setPage(0) }} />
        <select aria-label="Filtrar por seção" value={focused?.id ?? ''} onChange={event => select(event.target.value)}>
          <option value="">Todas as seções</option>
          {groups.map(group => <option value={group.id} key={group.id}>{group.title}</option>)}
        </select>
      </div>
      <div className="editorial-table">
        <table><thead><tr><th scope="col">Ordem</th><th scope="col">{playlist ? 'Música' : 'Cor'}</th><th scope="col">{detailName}</th><th scope="col">Ações</th></tr></thead>
          <tbody>{rows.map(({ group, item, index }) => <tr key={item.id}>
            <td>{String(index + 1).padStart(2, '0')}</td>
            <td><div className="dress-color-name"><strong>{item.title}</strong><DressSwatches colors={item.swatches} /></div>
              <div className="editorial-muted">{group.title}</div></td>
            <td>{item.detail}</td>
            <td><div className="editorial-buttons">
              <button type="button" className="editorial-small" disabled={pending} onClick={event => open({ groupId: group.id, item }, event.currentTarget)}>Editar</button>
              <button type="button" className="editorial-small" aria-label={`Mover ${item.title} para cima`} disabled={pending || index === 0}
                onClick={() => changeItems(group, move(group.items, index, -1))}>↑</button>
              <button type="button" className="editorial-small" aria-label={`Mover ${item.title} para baixo`} disabled={pending || index === group.items.length - 1}
                onClick={() => changeItems(group, move(group.items, index, 1))}>↓</button>
              <button type="button" className="editorial-small editorial-danger" disabled={pending} onClick={() => confirm(
                `Remover ${itemName}?`, 'O item será removido apenas do rascunho.',
                async () => changeItems(group, group.items.filter(row => row.id !== item.id)),
              )}>Excluir</button>
            </div></td>
          </tr>)}</tbody></table>
        {!rows.length && <p className="editorial-empty" role="status">Nenhum item encontrado. Limpe os filtros ou adicione um novo.</p>}
      </div>
      <div className="editorial-list-footer"><span className="editorial-muted">{rows.length ? `Mostrando ${first + 1}–${first + rows.length} de ${matching.length}` : 'Nenhum item'}</span>
        <div className="editorial-buttons">
          <button type="button" className="editorial-small" disabled={shownPage === 0} onClick={() => setPage(shownPage - 1)}>Anterior</button>
          <button type="button" className="editorial-small" disabled={first + pageLimit >= matching.length} onClick={() => setPage(shownPage + 1)}>Próxima</button>
        </div>
      </div>
    </section>
    <div className="editorial-footer">{bottomActions}</div>
    {editor && <CatalogDrawer editor={editor} groups={groups} section={section} trigger={trigger} close={() => edit(undefined)}
      saveGroup={saveGroup} saveItem={saveItem} />}
  </section>
}

function CatalogDrawer({ editor, section, groups, trigger, close, saveGroup, saveItem }: {
  editor: Edit; section: EventExtraSection; groups: CatalogGroup[]; trigger?: HTMLElement; close: () => void
  saveGroup: (group: CatalogGroup) => void; saveItem: (item: CatalogItem, target: string, source: string) => void
}) {
  const itemEditor = 'groupId' in editor
  const playlist = section === 'playlist'
  const itemName = playlist ? 'música' : 'cor'
  const original = itemEditor ? editor.item : editor.group
  const itemLimit = itemCapacity(section)
  const [title, setTitle] = useState(original?.title ?? '')
  const [detail, setDetail] = useState((itemEditor ? editor.item?.detail : editor.group?.note) ?? '')
  const [swatches, setSwatches] = useState((itemEditor ? editor.item?.swatches : undefined) ?? [])
  const [groupId, setGroupId] = useState(itemEditor ? editor.groupId : '')
  const [error, setError] = useState('')
  const sectionField = useId()
  const heading = itemEditor ? `${original ? 'Editar' : 'Adicionar'} ${itemName}` : original ? 'Editar seção' : 'Criar seção'
  return <Dialog title={heading} className="editorial-drawer" close={close} returnFocus={trigger}
    headingContext={<p className="editorial-dialog-context">Conteúdo do site / {playlist ? 'Playlist' : 'Dress-code'}</p>}>
    <form onSubmit={event => {
      event.preventDefault()
      if (!title.trim() || (itemEditor && playlist && !detail.trim())) { setError('Preencha os campos obrigatórios.'); return }
      const id = original?.id ?? crypto.randomUUID()
      if (itemEditor) {
        const target = groups.find(group => group.id === groupId)
        if (!target || (target.items.length >= itemLimit && !target.items.some(item => item.id === id))) {
          setError('Selecione uma seção com espaço disponível.'); return
        }
        saveItem({ id, title: title.trim(), detail: detail.trim(), ...(!playlist && swatches.length ? { swatches } : {}) }, groupId, editor.groupId)
      } else {
        if (groups.some(group => group.id !== id && group.title.toLocaleLowerCase() === title.trim().toLocaleLowerCase())) {
          setError('Já existe uma seção com este nome.'); return
        }
        saveGroup({ id, title: title.trim(), note: playlist ? undefined : detail.trim(), items: editor.group?.items ?? [] })
      }
    }}>
      <div className="editorial-drawer-body">
        <p className="editorial-hint">A edição modifica somente seu rascunho local. Salvar a versão editorial e publicá-la são ações separadas.</p>
        <label className="field"><strong>{itemEditor ? playlist ? 'Música' : 'Cor' : 'Título da seção'}</strong>
          <input autoFocus required maxLength={limits.short} value={title} onChange={event => setTitle(event.target.value)} /></label>
        {(itemEditor || !playlist) && <label className="field"><strong>{itemEditor ? playlist ? 'Artista' : 'Observação' : 'Orientação da seção (opcional)'}</strong>
          <textarea rows={3} required={itemEditor && playlist} maxLength={playlist ? limits.short : limits.extraNote}
            value={detail} onChange={event => setDetail(event.target.value)} /></label>}
        {itemEditor && !playlist && <fieldset className="editorial-swatch-fields">
          <legend>Amostras de cor</legend>
          {swatches.map((color, index) => <div className="editorial-swatch-row" key={index}>
            <label>Amostra {index + 1} <input type="color" value={color}
              onChange={event => setSwatches(swatches.map((value, position) => position === index ? event.target.value : value))} /></label>
            <output>{color.toUpperCase()}</output>
            <button type="button" aria-label={`Remover amostra ${index + 1}`}
              onClick={() => setSwatches(swatches.filter((_, position) => position !== index))}>Remover</button>
          </div>)}
          <button type="button" disabled={swatches.length >= limits.dressSwatches}
            onClick={() => setSwatches([...swatches, '#808080'])}>Adicionar amostra</button>
        </fieldset>}
        {itemEditor && <div className="field"><label htmlFor={sectionField}>Seção</label>
          <select id={sectionField} aria-describedby={sectionField + '-help'} value={groupId} onChange={event => setGroupId(event.target.value)}>{groups.map(group => <option key={group.id} value={group.id}
            disabled={group.items.length >= itemLimit && !group.items.some(item => item.id === editor.item?.id)}>{group.title}</option>)}</select>
          <small id={sectionField + '-help'}>Mover entre seções não altera os dados do item.</small>
        </div>}
        {error && <p role="alert">{error}</p>}
      </div>
      <div className="editorial-drawer-footer"><button type="button" onClick={close}>Cancelar</button>
        <button className="primary">Aplicar no rascunho</button></div>
    </form>
    <button type="button" className="editorial-close" aria-label="Fechar edição" onClick={close}>×</button>
  </Dialog>
}
