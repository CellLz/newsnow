import test from "node:test"
import assert from "node:assert/strict"
import { createEsaHandler } from "../adapters/esa/handler.mjs"
import { EsaCache } from "../server/adapters/esa-cache.ts"

test("ESA adapts argument order and strips OAuth secrets", async () => {
  let called = false
  let cached = false
  const worker = {
    async fetch(request, env, ctx) {
      called = true
      assert.equal(new URL(request.url).pathname, "/api/s")
      assert.deepEqual(env, { PRODUCTHUNT_API_TOKEN: "test" })
      ctx.waitUntil(Promise.resolve().then(() => { cached = true }))
      return Response.json({ status: "success" })
    },
  }
  const handler = createEsaHandler(worker)
  const response = await handler.fetch(new Request("https://example.com/api/s?id=baidu"), {}, {
    JWT_SECRET: "not forwarded",
    PRODUCTHUNT_API_TOKEN: "test",
  })
  assert.equal(response.status, 200)
  assert.equal(called, true)
  assert.equal(cached, true)
  assert.equal((await handler.fetch(new Request("https://example.com/"))).status, 404)
})

test("KV cache preserves data and handles missing or failing storage", async () => {
  const map = new Map()
  const cache = new EsaCache({
    async get(key) { return map.get(key) },
    async put(key, value) { map.set(key, value) },
    async delete(key) { map.delete(key) },
  })
  const items = [{ id: "1", title: "example", url: "https://example.com" }]
  await cache.set("baidu", items)
  const row = await cache.get("baidu")
  assert.deepEqual(row.items, items)
  assert.equal(row.id, "baidu")
  assert.ok(row.updated <= Date.now())
  assert.equal(await cache.get("missing"), undefined)
  assert.equal((await cache.getEntire(["baidu", "baidu", "missing"])).length, 1)
  await cache.delete("baidu")
  assert.equal(await cache.get("baidu"), undefined)
  const failing = new EsaCache({
    async get() { throw new Error("unavailable") },
    async put() { throw new Error("unavailable") },
    async delete() { throw new Error("unavailable") },
  })
  assert.equal(await failing.get("baidu"), undefined)
  await failing.set("baidu", items)
  await failing.delete("baidu")
})
