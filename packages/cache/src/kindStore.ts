/** An object of a {@link KindStore}, linked to the ones added before and after it. */
interface Entry<Value> {
  readonly id: string
  value: Value
  guildId: string | undefined
  older: Entry<Value> | undefined
  newer: Entry<Value> | undefined
}

/**
 * Objects of one kind, indexed by ID and by guild, the oldest evicted first.
 *
 * The order is a linked list: reading the first key of a `Map` gets slower with each key deleted
 * before it.
 */
export class KindStore<Value> {
  readonly #entries = new Map<string, Entry<Value>>()
  readonly #guilds = new Map<string, Set<Entry<Value>>>()
  #oldest: Entry<Value> | undefined
  #newest: Entry<Value> | undefined

  constructor(readonly limit: number) {}

  get(id: string): Value | undefined {
    return this.#entries.get(id)?.value
  }

  /** A replaced object keeps its age. */
  set(id: string, value: Value, guildId: string | undefined): void {
    const found = this.#entries.get(id)
    if (found) {
      found.value = value
      if (found.guildId === guildId) return
      this.#leaveGuild(found)
      found.guildId = guildId
      this.#joinGuild(found)
      return
    }
    const entry: Entry<Value> = { id, value, guildId, older: this.#newest, newer: undefined }
    if (this.#newest) this.#newest.newer = entry
    else this.#oldest = entry
    this.#newest = entry
    this.#entries.set(id, entry)
    this.#joinGuild(entry)
    if (this.#entries.size > this.limit && this.#oldest) this.delete(this.#oldest.id)
  }

  delete(id: string): void {
    const entry = this.#entries.get(id)
    if (!entry) return
    this.#entries.delete(id)
    this.#leaveGuild(entry)
    const { older, newer } = entry
    if (older) older.newer = newer
    else this.#oldest = newer
    if (newer) newer.older = older
    else this.#newest = older
  }

  list(guildId?: string): Value[] {
    const entries = guildId === undefined ? this.#entries.values() : this.#guilds.get(guildId)
    return Array.from(entries ?? [], (entry) => entry.value)
  }

  deleteGuild(guildId: string): void {
    for (const { id } of this.#guilds.get(guildId) ?? []) this.delete(id)
  }

  #joinGuild(entry: Entry<Value>): void {
    if (entry.guildId === undefined) return
    const guild = this.#guilds.get(entry.guildId)
    if (guild) guild.add(entry)
    else this.#guilds.set(entry.guildId, new Set([entry]))
  }

  #leaveGuild(entry: Entry<Value>): void {
    if (entry.guildId === undefined) return
    const guild = this.#guilds.get(entry.guildId)
    guild?.delete(entry)
    if (guild?.size === 0) this.#guilds.delete(entry.guildId)
  }
}
