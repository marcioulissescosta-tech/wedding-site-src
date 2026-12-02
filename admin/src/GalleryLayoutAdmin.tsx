import { useState } from 'react'
import { ADMIN_GALLERY_API, galleryLayouts, layoutLabels, type GalleryAdminPreview, type GalleryPhoto, type GalleryPresentation } from '../../shared/gallery'
import { GalleryPictureList } from '../../src/GalleryPictureList'
import '../../src/photo-journey.css'
import { request } from './api'
import { QueryFeedback, useQuery } from './components'
import type { Run } from './forms'
import { GalleryDrawer, GallerySurface } from './GalleryPresentation'

type Ops = { revision: number; pending: boolean; run: Run }
type Versioned = GalleryPresentation & { version: number }

function Preview({ event, revision, layout, displayLabels, trigger, close }: GalleryPresentation & {
  event: string; revision: number; trigger: HTMLElement; close: () => void
}) {
  const [position, turn] = useState(0)
  const [selected, open] = useState<{ item: GalleryPhoto; trigger: HTMLElement }>()
  const preview = useQuery<GalleryAdminPreview | null>('/gallery/settings/' + encodeURIComponent(event) + '/preview', revision)
  const src = (item: GalleryPhoto) => ADMIN_GALLERY_API + '/preview-media/' + item.mediaId + '?eventId=' + encodeURIComponent(event)
  const item = selected?.item
  return <GalleryDrawer title="Prévia da galeria" trigger={trigger} close={close}>
    <QueryFeedback {...preview} data={preview.data === null ? [] : preview.data} />
    {preview.data === null && <p>Nenhum álbum com fotos disponíveis para convidados neste evento.</p>}
    {preview.data && <section className="book-page gallery-preview-book">
      <header className="book-head">
        <span className="photo-journey-eyebrow">Nosso livro de memórias</span>
        <h3>{preview.data.album.title}</h3>
        <p>Prévia privada do preset {layoutLabels[layout]}.</p>
      </header>
      <GalleryPictureList items={preview.data.items} layout={layout} position={Math.min(position, preview.data.items.length - 1)} turn={turn}
        renderPhoto={photo => <button type="button" className="gallery-photo-button" aria-label={'Ampliar ' + photo.title}
          onClick={action => open({ item: photo, trigger: action.currentTarget })}>
          <span className="gallery-photo"><img src={src(photo)} alt={photo.alt} loading="lazy" width={photo.width} height={photo.height} /></span>
        </button>} />
    </section>}
    {item && selected && <GalleryDrawer title={item.title} trigger={selected.trigger} close={() => open(undefined)}>
      <img className="admin-gallery-preview" src={src(item)} alt={item.alt} width={item.width} height={item.height} />
      {displayLabels && item.label && <p>{item.label}</p>}
      {item.caption && <p>{item.caption}</p>}
    </GalleryDrawer>}
  </GalleryDrawer>
}

function LayoutForm({ event, settings, ops }: { event: string; settings: Versioned; ops: Ops }) {
  const [layout, setLayout] = useState(settings.layout)
  const [displayLabels, setLabels] = useState(settings.displayLabels)
  const [preview, open] = useState<HTMLElement>()
  return <><form className="gallery-layout-form" onSubmit={eventAction => {
    eventAction.preventDefault()
    void ops.run(async () => {
      await request('/gallery/settings/' + encodeURIComponent(event), 'PATCH', { version: settings.version, layout, displayLabels })
    }, 'Apresentação da galeria atualizada.')
  }}>
    <fieldset disabled={ops.pending}>
      <div className="field"><label htmlFor="gallery-preset">Preset provisório</label>
        <select id="gallery-preset" value={layout} onChange={action => setLayout(action.target.value as GalleryPresentation['layout'])}>
          {galleryLayouts.map(value => <option key={value} value={value}>{layoutLabels[value]}</option>)}
        </select></div>
      <label className="check"><input type="checkbox" checked={displayLabels} onChange={action => setLabels(action.target.checked)} /> Exibir rótulos das fotos</label>
      <p>Preset em uso: <strong>{layoutLabels[settings.layout]}</strong></p>
      <div className="actions">
        <button type="button" onClick={action => open(action.currentTarget)}>Pré-visualizar</button>
        <button className="primary">Salvar layout</button>
      </div>
    </fieldset>
  </form>
    {preview && <Preview event={event} revision={ops.revision} layout={layout} displayLabels={displayLabels} trigger={preview} close={() => open(undefined)} />}
  </>
}

export function GalleryLayoutAdmin({ event, ops }: { event: string; ops: Ops }) {
  const settings = useQuery<Versioned>('/gallery/settings/' + encodeURIComponent(event), ops.revision)
  return <GallerySurface title="Apresentação da galeria" hint="Configurações de layout, etiquetas e visibilidade — separadas da fila de moderação.">
    <QueryFeedback {...settings} />
    {settings.data && <LayoutForm key={settings.data.version} event={event} settings={settings.data}
      ops={{ ...ops, pending: ops.pending || Boolean(settings.refreshing) }} />}
  </GallerySurface>
}
