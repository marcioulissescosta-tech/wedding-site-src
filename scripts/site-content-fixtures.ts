import type { ContentBySection, ContentSection } from '../shared/siteContent.ts'
import type { createFixtureRuntime } from './rsvp-fixtures.ts'

type Database = Awaited<ReturnType<ReturnType<typeof createFixtureRuntime>['getD1Database']>>
export const syntheticStory = { blocks: [{ title: 'História sintética da suíte local', body: 'Trecho fictício de teste com acentos.\nNenhum detalhe do casamento está confirmado.' }] }

export async function seedSiteContent<K extends ContentSection>(db: Database, id: string, section: K, value: ContentBySection[K], visible = false) {
  if (!id.startsWith('fixture-') || section === 'event') throw new Error('Fixture editorial exige um evento fictício e uma seção sem dados operacionais.')
  const now = Date.now()
  const draft = JSON.stringify(value)
  await db.batch([
    db.prepare(`INSERT INTO site_content(event_id,section,draft_json,public_json,approved_by,approved_at,public_revision,created_at,updated_at,version)
      VALUES (?,?,?,?,?,?,?,?,?,?)`).bind(id, section, draft, visible ? draft : null, visible ? 'a'.repeat(64) : null,
      visible ? now : null, visible ? 1 : null, now, now, visible ? 2 : 1),
    ...visible ? [db.prepare('INSERT INTO site_content_selection(id,event_id,version,updated_at) VALUES (1,?,1,?)').bind(id, now)] : [],
  ])
}
