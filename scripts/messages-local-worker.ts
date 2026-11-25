import { createPublicWorker } from '../worker/public/index'
import type { MessageGenerationService } from '../worker/gifts/message-generation'

export const fake: MessageGenerationService = {
  async generate({ tone }) {
    return {
      romantico: 'Que o amor faça morada em cada pequeno gesto da vida a dois.',
      divertido: 'Que nunca faltem risadas, histórias e sobremesa para compartilhar!',
      emocionante: 'Que a caminhada de vocês seja feita de carinho e lindas memórias.',
      elegante: 'Desejo a vocês uma vida de cumplicidade, serenidade e alegria.',
    }[tone]
  },
}

export default createPublicWorker(fake)
