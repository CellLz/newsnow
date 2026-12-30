import type { NewsItem, SourceID } from "@shared/types"

const cloudflareOrigin = "https://news.lxy0.com"
const cloudflarePreferred = new Set<string>([
  "github",
  "github-trending-today",
  "v2ex",
  "v2ex-share",
  "hackernews",
])

type Result = { items: NewsItem[], provider: "esa" | "cloudflare" }
type Getter = () => Promise<NewsItem[]>

export function preferCloudflare(id: string) {
  return cloudflarePreferred.has(id)
}

function validItems(value: unknown): NewsItem[] {
  if (!Array.isArray(value)) throw new Error("Invalid source response")
  const items = value.filter(item => item && (typeof item.id === "string" || typeof item.id === "number")
    && typeof item.title === "string" && item.title.trim()
    && typeof item.url === "string" && item.url.trim())
  if (!items.length) throw new Error("Source returned no usable items")
  return items.slice(0, 30)
}

async function within(get: Getter, ms: number): Promise<NewsItem[]> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const value = await Promise.race([
      Promise.resolve().then(get),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Source deadline exceeded")), ms)
      }),
    ])
    return validItems(value)
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

export async function fetchCloudflareSource(id: SourceID, fetcher: typeof fetch = fetch): Promise<NewsItem[]> {
  const url = new URL("/api/s", cloudflareOrigin)
  url.searchParams.set("id", id)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 3800)
  try {
    const response = await fetcher(url.toString(), {
      headers: { Accept: "application/json", "X-NewsNow-Fallback": "1" },
      redirect: "error",
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`Cloudflare API HTTP ${response.status}`)
    const data = await response.json() as { status?: unknown, id?: unknown, items?: unknown }
    if ((data.status !== "success" && data.status !== "cache") || data.id !== id)
      throw new Error("Invalid Cloudflare API response")
    return validItems(data.items)
  } finally {
    clearTimeout(timer)
  }
}

// The per-attempt deadlines reserve time for both providers within ESA's gateway
// wait limit. Some multi-request sources can still exhaust the platform quota.
export async function fetchWithFallback(
  id: SourceID,
  local: Getter,
  remote: Getter = () => fetchCloudflareSource(id),
  deadlines = { local: 4200, remote: 4000 },
): Promise<Result> {
  const attempts: Array<{ provider: Result["provider"], getter: Getter, ms: number }> = preferCloudflare(id)
    ? [{ provider: "cloudflare", getter: remote, ms: deadlines.remote }, { provider: "esa", getter: local, ms: deadlines.local }]
    : [{ provider: "esa", getter: local, ms: deadlines.local }, { provider: "cloudflare", getter: remote, ms: deadlines.remote }]
  for (const attempt of attempts) {
    try {
      const items = await within(attempt.getter, attempt.ms)
      console.log(`[newsnow-esa] ${id} served by ${attempt.provider}`)
      return { items, provider: attempt.provider }
    } catch (error) {
      console.log(`[newsnow-esa] ${id} ${attempt.provider} failed: ${error instanceof Error ? error.message : "unknown error"}`)
    }
  }
  throw new Error(`No usable data from ESA or Cloudflare for ${id}`)
}
