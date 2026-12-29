import type { Provider } from '../../src/contracts'

/** Model IDs are intentionally explicit and can be updated after checking provider docs. */
export const models: Record<Provider, string[]> = {
  subq: ['subq-savant-1.5', 'subq-savant-1.4', 'subq-savant-latest'],
  openai: ['gpt-6.3-astra', 'gpt-6.2-sol'],
  gemini: ['gemini-4-neon', 'gemini-4-hydrogen'],
  claude: ['claude-sonnet-5-6', 'claude-haiku-5-5'],
}
