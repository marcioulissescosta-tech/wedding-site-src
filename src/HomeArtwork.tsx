import { useState } from 'react'
import { HOME_MEDIA_API, type HomeHero } from '../shared/siteContent'

export function HomeArtwork({ hero }: { hero?: HomeHero }) {
  const [failed, setFailed] = useState<string>()
  return <div className="hero-art">
    {hero && failed !== hero.id
      ? <img className="home-photo" src={HOME_MEDIA_API + '/' + hero.id} width={hero.width} height={hero.height}
        fetchPriority="high" alt={hero.alt} onError={() => setFailed(hero.id)} />
      : <img src="/visual/floral-960.webp" srcSet="/visual/floral-560.webp 560w, /visual/floral-960.webp 960w" sizes="100vw"
        width={960} height={1200} fetchPriority="high" alt="" />}
  </div>
}
