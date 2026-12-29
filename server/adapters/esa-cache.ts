import type { NewsItem } from "@shared/types"
import type { CacheInfo } from "../types"

interface KV {
  get: (key: string, options: { type: "text" }) => Promise<string | undefined>
  put: (key: string, value: string) => Promise<unknown>
  delete: (key: string) => Promise<unknown>
}

type EsaGlobal = typeof globalThis & {
  EdgeKV?: new (options: { namespace: string }) => KV
  __NEWSNOW_ESA__?: boolean
}

const runtime = globalThis as EsaGlobal
const prefix = "newsnow:source:v1:"

export function isEsaRuntime() {
  return runtime.__NEWSNOW_ESA__ === true || typeof runtime.EdgeKV === "function"
}

export class EsaCache {
  private readonly kv: KV

  constructor(kv: KV) {
    this.kv = kv
  }

  async get(key: string): Promise<CacheInfo | undefined> {
    try {
      const raw = await this.kv.get(prefix + key, { type: "text" })
      if (!raw) return
      const row = JSON.parse(raw) as CacheInfo
      if (row.id === key && Number.isFinite(row.updated) && Array.isArray(row.items)) return row
    } catch {
      // KV outages or invalid values must not block live source fetching.
      console.log("[newsnow-esa] KV read failed")
    }
  }

  async set(key: string, value: NewsItem[]) {
    try {
      await this.kv.put(prefix + key, JSON.stringify({
        id: key,
        updated: Date.now(),
        items: value,
      }))
    } catch {
      // Serving live data is more important than a successful cache write.
      console.log("[newsnow-esa] KV write failed")
    }
  }

  async getEntire(keys: string[]): Promise<CacheInfo[]> {
    const ids = [...new Set(keys)].slice(0, 100)
    const results: CacheInfo[] = []
    // Limit concurrent operations. HTTP fetch limits remain platform-specific.
    for (let i = 0; i < ids.length; i += 4) {
      const batch = await Promise.all(ids.slice(i, i + 4).map(key => this.get(key)))
      for (const row of batch) if (row) results.push(row)
    }
    return results
  }

  async delete(key: string) {
    try {
      await this.kv.delete(prefix + key)
    } catch {
      console.log("[newsnow-esa] KV delete failed")
    }
  }
}

export function createEsaCache(): EsaCache | undefined {
  try {
    if (typeof runtime.EdgeKV === "function") {
      return new EsaCache(new runtime.EdgeKV({ namespace: "newsnow" }))
    }
  } catch {
    console.log("[newsnow-esa] KV unavailable; using live sources")
  }
}
