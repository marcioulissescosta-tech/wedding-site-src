import { useState } from 'react'
import { HOME_MEDIA_API, type HomeHero } from '../shared/siteContent'

export function HomeArtwork({ hero }: { hero?: HomeHero }) {
  const [failed, setFailed] = useState<string>()
  const [loaded, setLoaded] = useState<string>()
  const photo = hero && failed !== hero.id ? hero : undefined
  return <div className="hero-art">
    {(!photo || loaded !== photo.id) && <img src="/visual/floral-960.webp"
      srcSet="/visual/floral-560.webp 560w, /visual/floral-960.webp 960w" sizes="100vw" width={960} height={1200} alt="" />}
    {photo && <img key={photo.id} className="home-photo" src={HOME_MEDIA_API + '/' + photo.id}
      width={photo.width} height={photo.height} fetchPriority="high" alt={photo.alt} data-ready={loaded === photo.id}
      onLoad={() => setLoaded(photo.id)} onError={() => setFailed(photo.id)} />}
  </div>
}
