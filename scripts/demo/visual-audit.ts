import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { stripVTControlCharacters } from 'node:util'

export function visualAudit() {
  const failures: string[] = []
  return {
    check(viewport: string, assertion: () => void) {
      try { assertion() }
      catch (error) {
        if (process.env.UX_025C_AUDIT !== '1' || !(error instanceof Error) || !('matcherResult' in error)) throw error
        failures.push('## ' + viewport + '\n\n```text\n' + stripVTControlCharacters(error.message) + '\n```')
      }
    },
    async save(output: string) {
      if (failures.length) {
        await writeFile(join(output, 'divergencias.md'), '# FAIL — Verificações visuais fora da referência\n\n' + failures.join('\n\n') + '\n')
      }
    },
  }
}
