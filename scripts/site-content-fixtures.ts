import type { ContentBySection, ContentSection, EventExtraSection } from '../shared/siteContent.ts'
import type { createFixtureRuntime } from './rsvp-fixtures.ts'

type Database = Awaited<ReturnType<ReturnType<typeof createFixtureRuntime>['getD1Database']>>
export const syntheticStory = { blocks: [{ title: 'História sintética da suíte local', body: 'Trecho fictício de teste com acentos.\nNenhum detalhe do casamento está confirmado.' }] }

export function syntheticEventExtras(): Pick<ContentBySection, EventExtraSection> {
  const id = () => crypto.randomUUID()
  return {
    playlist: { sections: [
      { id: id(), title: 'Recepção fictícia', tracks: [
        { id: id(), title: 'Primeira faixa fictícia', artist: 'Intérprete sintético' },
        { id: id(), title: 'Segunda faixa fictícia', artist: 'Outro intérprete sintético' },
      ] },
      { id: id(), title: 'Encerramento fictício', tracks: [] },
    ] },
    'dress-code': { sections: [{ id: id(), title: 'Orientações fictícias', note: 'Cenário de homologação.',
      colors: [{ id: id(), name: 'Azul fictício', note: 'Observação ilustrativa.', swatches: ['#001f54', '#87ceeb'] },
        { id: id(), name: 'Verde fictício', note: '' }] }] },
  }
}

export async function seedSiteContent<K extends ContentSection>(db: Database, id: string, section: K, value: ContentBySection[K], visible = false, select = visible) {
  if (!id.startsWith('fixture-') || section === 'event') throw new Error('Fixture editorial exige um evento fictício e uma seção sem dados operacionais.')
  const now = Date.now()
  const draft = JSON.stringify(value)
  await db.batch([
    db.prepare(`INSERT INTO site_content(event_id,section,draft_json,public_json,approved_by,approved_at,public_revision,created_at,updated_at,version)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(id, section, draft, visible ? draft : null, visible ? 'a'.repeat(64) : null,
      visible ? now : null, visible ? 1 : null, now, now, visible ? 2 : 1),
    ...select ? [db.prepare('INSERT INTO site_content_selection(id,event_id,version,updated_at) VALUES (1,?,1,?)').bind(id, now)] : [],
  ])
}
