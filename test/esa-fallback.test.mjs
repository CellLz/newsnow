import test from "node:test"
import assert from "node:assert/strict"
import { fetchWithFallback, fetchCloudflareSource } from "../server/adapters/esa-fallback.ts"

const items = [{ id: 1, title: "News", url: "https://example.com/news" }]

test("domestic source uses ESA when successful, without invoking Cloudflare", async () => {
  let remoteCalls = 0
  const result = await fetchWithFallback("baidu", async () => items, async () => { remoteCalls++; return items })
  assert.equal(result.provider, "esa")
  assert.equal(remoteCalls, 0)
})

test("error, empty and invalid results trigger Cloudflare automatically", async () => {
  for (const local of [async () => { throw new Error("network") }, async () => [], async () => [{ title: "" }]]) {
    const result = await fetchWithFallback("baidu", local, async () => items)
    assert.equal(result.provider, "cloudflare")
    assert.deepEqual(result.items, items)
  }
})

test("Cloudflare-preferred sources skip ESA when remote succeeds; ESA serves if remote fails", async () => {
  let localCalls = 0
  const local = async () => { localCalls++; return items }
  assert.equal((await fetchWithFallback("github", local, async () => items)).provider, "cloudflare")
  assert.equal(localCalls, 0)
  assert.equal((await fetchWithFallback("github", local, async () => [])).provider, "esa")
  assert.equal(localCalls, 1)
})

test("timeout triggers backup, both failures reject for stale cache handling", async () => {
  const never = () => new Promise(() => {})
  const result = await fetchWithFallback("baidu", never, async () => items, { local: 10, remote: 100 })
  assert.equal(result.provider, "cloudflare")
  await assert.rejects(fetchWithFallback("baidu", async () => [], async () => []), /No usable data/)
})

test("Cloudflare API requires matching source ID and nonempty valid response", async () => {
  const good = await fetchCloudflareSource("baidu", async (url, options) => {
    assert.equal(url, "https://news.lxy0.com/api/s?id=baidu")
    assert.equal(options.headers["X-NewsNow-Fallback"], "1")
    assert.equal(options.redirect, "error")
    return Response.json({ status: "cache", id: "baidu", items })
  })
  assert.deepEqual(good, items)
  await assert.rejects(fetchCloudflareSource("baidu", async () => new Response("Access denied", { status: 403 })))
  await assert.rejects(fetchCloudflareSource("baidu", async () => Response.json({ status: "success", id: "github", items })))
  await assert.rejects(fetchCloudflareSource("baidu", async () => Response.json({ status: "success", id: "baidu", items: [] })))
})
