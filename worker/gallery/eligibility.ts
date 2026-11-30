import { activeEvent } from '../gifts/storage'

// Query parameters: ?1 for the evaluation time, ?2 for the authorized event.
export const visible = `a.deleted_at IS NULL AND p.deleted_at IS NULL AND a.published = 1 AND p.published = 1
  AND ${activeEvent} AND a.event_id = ?2
  AND min(a.visibility, p.visibility) >= 1
  AND ((a.system_kind IS NULL AND NOT EXISTS (SELECT 1 FROM guest_photo_submissions s WHERE s.id=p.id))
    OR (a.system_kind='guest_uploads' AND EXISTS (SELECT 1 FROM guest_photo_submissions s
      WHERE s.id=p.id AND s.album_id=a.id AND s.media_id=m.id AND s.event_id=a.event_id AND s.status='APPROVED')))`

export const relation = `FROM gallery_albums a JOIN events e ON e.id = a.event_id
  JOIN gallery_items p ON p.album_id = a.id JOIN gallery_media m ON m.id = p.media_id AND m.state = 'ACTIVE'`
