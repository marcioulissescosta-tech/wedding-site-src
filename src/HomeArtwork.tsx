import { useState } from 'react'
import { HOME_MEDIA_API, type HomeHero } from '../shared/siteContent'

const sizes = '(min-width: 64rem) 28rem, (min-width: 48rem) 44vw, (min-width: 30rem) 26rem, 90vw'

export function HomeArtwork({ hero }: { hero?: HomeHero }) {
  const [failed, setFailed] = useState<string>()
  return <div className="hero-art">
    {hero && failed !== hero.id
      ? <img className="home-photo" src={HOME_MEDIA_API + '/' + hero.id} width={hero.width} height={hero.height}
        fetchPriority="high" alt={hero.alt} onError={() => setFailed(hero.id)} />
      : <img src="/visual/floral-960.webp" srcSet="/visual/floral-560.webp 560w, /visual/floral-960.webp 960w" sizes={sizes}
        width={960} height={1200} fetchPriority="high" alt="" />}
  </div>
}
