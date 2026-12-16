import { useId, useState } from 'react'
import { ADMIN_GALLERY_API, GALLERY_SOURCE_BYTES, type GalleryPosition } from '../../shared/gallery'
import { messageFor } from './api'
import { normalizedImage } from './normalize-image'
import type { Run } from './forms'

type Reference = { id: string; title: string }
type Upload = { id: string; file: File; state: 'queued' | 'sending' | 'done' | 'failed'; error?: string }

export function GalleryPositionPicker({ label, options, position, change, endLabel }: {
  label: string; options: Reference[]; position: GalleryPosition | null
  change: (value: GalleryPosition | null) => void; endLabel: string
}) {
  const name = useId()
  return <fieldset className="gallery-position">
    <legend>{label}</legend>
    <label className="check"><input type="radio" name={name} checked={!position} onChange={() => change(null)} />{endLabel}</label>
    {(['before', 'after'] as const).map(side => <div className="gallery-position-row" key={side}>
      <label className="check"><input type="radio" name={name} checked={position?.side === side} disabled={!options.length}
        onChange={() => change({ side, reference: options[0].id })} />{side === 'before' ? 'Antes de' : 'Depois de'}</label>
      <select aria-label={side === 'before' ? 'Referência antes' : 'Referência depois'} disabled={position?.side !== side}
        value={position?.side === side ? position.reference : ''} onChange={event => change({ side, reference: event.target.value })}>
        <option value="" disabled>Selecione um registro…</option>
        {options.map(option => <option key={option.id} value={option.id}>{option.title}</option>)}
      </select>
    </div>)}
  </fieldset>
}

function fileTitle(file: File) {
  return Array.from(file.name.replace(/\.[^.]+$/, '').replace(/[\p{Cc}\p{Cf}]/gu, '').normalize('NFC').trim())
    .slice(0, 120).join('').trim() || 'Foto'
}

export function GalleryUpload({ album, referenceOptions, run, pending, close }: {
  album: string; referenceOptions: Reference[]; run: Run; pending: boolean; close: () => void
}) {
  const [queue, setQueue] = useState<Upload[]>([])
  const [working, setWorking] = useState(false)
  const [position, setPosition] = useState<GalleryPosition | null>(null)
  const [dragging, setDragging] = useState(false)
  const fileInput = useId()
  const busy = pending || working
  const completed = queue.filter(item => item.state === 'done').length
  const attempted = queue.filter(item => item.state === 'done' || item.state === 'failed').length

  function add(files: FileList) {
    if (!busy) setQueue(previous => [...previous, ...Array.from(files, file => ({ id: crypto.randomUUID(), file, state: 'queued' as const }))])
  }
  function update(id: string, state: Upload['state'], error?: string) {
    setQueue(previous => previous.map(item => item.id === id ? { ...item, state, error } : item))
  }
  async function send() {
    if (busy) return
    setWorking(true)
    try {
      await run(async () => {
        let anchor = position
        for (const item of queue) {
          if (item.state !== 'done') {
            update(item.id, 'sending')
            try {
              const body = await normalizedImage(item.file)
              const headers = { 'Content-Type': 'image/png', 'X-Upload-Id': item.id,
                'X-Photo-Name': encodeURIComponent(fileTitle(item.file)),
                ...(anchor && { 'X-Photo-Reference': anchor.reference, 'X-Photo-Side': anchor.side }) }
              const response = await fetch(`${ADMIN_GALLERY_API}/albums/${album}/upload`, {
                method: 'PUT', body, headers, credentials: 'same-origin', mode: 'same-origin', cache: 'no-store',
                redirect: 'error', referrerPolicy: 'origin',
              })
              if (!response.ok) {
                const failure = await response.json().catch(() => ({})) as { error?: string }
                throw new Error(response.status === 413 || failure.error === 'invalid_image' ? 'invalid_gallery_image' : failure.error)
              }
              update(item.id, 'done')
            } catch (error) {
              update(item.id, 'failed', messageFor(error))
              continue
            }
          }
          if (anchor?.side === 'after') anchor = { side: 'after', reference: item.id }
        }
      }, 'Envio processado. Confira o resultado de cada arquivo.')
    } finally { setWorking(false) }
  }

  return <section className="guest-surface gallery-upload-panel" aria-label="Adicionar fotos ao álbum">
    <header className="guest-surface-head gallery-inline-heading"><div><h2>Adicionar fotos ao álbum</h2>
      <p>As fotos concluídas entram neste álbum como privadas e não publicadas.</p></div>
      <button type="button" disabled={busy} onClick={close}>Fechar envio</button></header>
    <div className="gallery-upload-body">
      <div>
        <div className="gallery-upload-drop" data-dragging={dragging} onDragOver={event => { event.preventDefault(); if (!busy) setDragging(true) }}
          onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); add(event.dataTransfer.files) }}>
          <span aria-hidden="true">⇧</span><strong>Arraste e solte as fotos aqui</strong>
          <label className="field" htmlFor={fileInput}>Escolher arquivos</label>
          <input id={fileInput} type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={busy}
            onChange={event => { if (event.target.files) add(event.target.files); event.target.value = '' }} />
        </div>
        <p className="guest-muted">PNG, JPEG ou WebP. Até {GALLERY_SOURCE_BYTES / 1024 / 1024} MB por arquivo.</p>
      </div>
      <fieldset disabled={busy}>
        <p>O nome do arquivo preenche o título e o rótulo. Legenda e texto alternativo podem ser ajustados depois.</p>
        <GalleryPositionPicker label="Posicionar fotos" options={referenceOptions} position={position} change={setPosition} endLabel="No fim do álbum" />
      </fieldset>
    </div>
    {queue.length > 0 && <div className="gallery-upload-progress">
      <p role="status">{completed} de {queue.length} fotos adicionadas</p>
      <progress aria-label="Arquivos processados" value={attempted} max={queue.length} />
      <ul>{queue.map(item => <li key={item.id}>
        <strong>{item.file.name}</strong> · {item.state === 'done' ? 'Concluído' : item.state === 'sending' ? 'Preparando ou enviando…'
          : item.state === 'failed' ? item.error : 'Aguardando envio'}
        {!busy && item.state !== 'done' && <button type="button" onClick={() => setQueue(previous => previous.filter(entry => entry.id !== item.id))}>Remover da fila</button>}
      </li>)}</ul>
      <button type="button" className="primary" disabled={busy || completed === queue.length} onClick={() => void send()}>
        {queue.some(item => item.state === 'failed') ? 'Enviar arquivos pendentes' : 'Enviar fotos'}
      </button>
    </div>}
  </section>
}
