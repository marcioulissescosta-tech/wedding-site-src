import { messageTones, type MessageTone } from '../../shared/messages'
import { messageText } from './message-input'

export interface MessageGenerationService {
  generate(input: { tone: MessageTone; context: 'wedding_gift' }): Promise<unknown>
}

export interface WorkersAi { run(model: string, parameters: Record<string, unknown>): Promise<unknown> }
export const candidateModel = '@cf/google/gemma-4-26b-a4b-it'
export const outputTokens = 160

export function workersAi(binding: WorkersAi, model: string): MessageGenerationService {
  return {
    async generate({ tone }) {
      const result = await binding.run(model, {
        messages: [
          { role: 'system', content: 'Escreva em português brasileiro uma mensagem curta e respeitosa de votos de casamento junto a um presente simbólico. Escreva apenas o texto, em até 500 caracteres, sem nomes, dados pessoais, valores, links ou instruções de pagamento.' },
          { role: 'user', content: `Tom: ${messageTones[tone]}.` },
        ],
        stream: false, max_completion_tokens: outputTokens,
      }) as { response?: unknown; choices?: { message?: { content?: unknown } }[] } | null
      return result?.response ?? result?.choices?.[0]?.message?.content
    },
  }
}

export function safeSuggestion(input: unknown) {
  const text = messageText(input)
  if (text && !/[<>@`\d]|https?:|www\./i.test(text)) return text
}
