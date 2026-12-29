import { existsSync, readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Provider, PreferenceChange } from '../src/contracts'
import { models } from './ai/models'

type Storage = {
  isAsyncEncryptionAvailable(): Promise<boolean>
  encryptStringAsync(value: string): Promise<Buffer>
  decryptStringAsync(value: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>
}
type Data = {
  provider: Provider
  model: string
  keys: Partial<Record<Provider, string>>
  offline: boolean
  flashPath?: string
}
export const providers = Object.keys(models) as Provider[]
export const allowed = (provider: Provider, model: string) =>
  providers.includes(provider) && models[provider].includes(model)
export class Vault {
  // Session-only entries are OS-encrypted too. They never enter Data or any settings file.
  private readonly temporary: Data['keys'] = {}
  private recovery?: string
  private file: string
  private data: Data = { provider: 'subq', model: models.subq[0], keys: {}, offline: false }
  constructor(
    root: string,
    private storage: Storage,
  ) {
    mkdirSync(root, { recursive: true })
    this.file = join(root, 'studio-settings.json')
    if (existsSync(this.file)) {
      const original = readFileSync(this.file, 'utf8')
      let stored
      try {
        stored = JSON.parse(original)
      } catch {
        stored = null
      }
      if (!stored?.keys || typeof stored.keys !== 'object' || Array.isArray(stored.keys)) {
        this.recovery = original
        this.data.offline = true
        return
      }
      const keys: Data['keys'] = {}
      let valid = allowed(stored.provider, stored.model) && typeof stored.offline === 'boolean'
      for (const [id, blob] of Object.entries(stored.keys)) {
        if (
          !providers.includes(id as Provider) ||
          typeof blob !== 'string' ||
          !blob.length ||
          blob.length > 65536 ||
          Buffer.from(blob, 'base64').toString('base64') !== blob
        ) {
          valid = false
          continue
        }
        keys[id as Provider] = blob
      }
      if (allowed(stored.provider, stored.model)) {
        this.data.provider = stored.provider
        this.data.model = stored.model
      }
      this.data.offline = !valid || stored.offline
      this.data.keys = keys
      if (
        typeof stored.flashPath === 'string' &&
        stored.flashPath.length <= 32767 &&
        !stored.flashPath.includes('\0')
      )
        this.data.flashPath = stored.flashPath
    }
  }
  private save(next: Data) {
    if (this.recovery !== undefined) {
      // Only when saving new settings, preserve the unreadable file first.
      writeFileSync(this.file + '.damaged-' + Date.now(), this.recovery, { flag: 'wx', mode: 0o600 })
    }
    writeFileSync(this.file + '.tmp', JSON.stringify(next), { mode: 0o600 })
    renameSync(this.file + '.tmp', this.file)
    this.recovery = undefined
    this.data = next
  }
  get flashPath() {
    return this.data.flashPath
  }
  set flashPath(path: string | undefined) {
    this.save({ ...this.data, flashPath: path })
  }
  preferences() {
    const { provider, model, offline, keys } = this.data
    return {
      provider,
      model,
      offline,
      ...(this.recovery !== undefined ? { recovered: true } : {}),
      connected: providers.filter((p) => !!keys[p] || !!this.temporary[p]),
      temporary: providers.filter((p) => !!this.temporary[p]),
    }
  }
  async update(change: PreferenceChange) {
    const { provider, model, key, remove, offline, sessionOnly } = change
    if (
      (sessionOnly !== undefined && typeof sessionOnly !== 'boolean') ||
      (sessionOnly && !key) ||
      (remove !== undefined && typeof remove !== 'boolean')
    )
      throw Error('Choose a key setting.')
    if (!allowed(provider, model) || typeof offline !== 'boolean' || (remove && key))
      throw Error('Choose a provider and model.')
    let replacement: string | undefined
    if (key !== undefined) {
      if (typeof key !== 'string' || !/^\S{6,2048}$/.test(key.trim()))
        throw Error('Enter a complete key without spaces.')
      if (!(await this.storage.isAsyncEncryptionAvailable()))
        throw Error('Secure storage is unavailable. The key was not saved.')
      replacement = (await this.storage.encryptStringAsync(key.trim())).toString('base64')
    }
    const keys = { ...this.data.keys }
    if (remove || sessionOnly) delete keys[provider]
    if (replacement && !sessionOnly) keys[provider] = replacement
    this.save({ ...this.data, provider, model, offline, keys })
    if (sessionOnly && replacement) this.temporary[provider] = replacement
    else if (remove || replacement) delete this.temporary[provider]
  }
  async credential(provider: Provider) {
    if (this.data.offline || !providers.includes(provider)) return
    const blob = this.temporary[provider] ?? this.data.keys[provider]
    if (!blob) return
    const { result, shouldReEncrypt } = await this.storage.decryptStringAsync(Buffer.from(blob, 'base64'))
    if (this.data.offline || blob !== (this.temporary[provider] ?? this.data.keys[provider])) return
    if (shouldReEncrypt && !this.temporary[provider]) {
      const updated = (await this.storage.encryptStringAsync(result)).toString('base64')
      if (this.data.offline || this.data.keys[provider] !== blob || this.temporary[provider]) return
      this.save({ ...this.data, keys: { ...this.data.keys, [provider]: updated } })
    }
    return result
  }
}
