// ESA fetch(request, context, env) differs from Cloudflare's parameter order.
// Static assets and SPA fallback are served by ESA Pages, not this worker.
export function createEsaHandler(worker) {
  return {
    async fetch(request, context, env) {
      globalThis.__NEWSNOW_ESA__ = true
      const url = new URL(request.url)
      if (!url.pathname.startsWith("/api/")) {
        return new Response("Not Found", { status: 404 })
      }
      // Do not expose account credentials to the worker. NewsNow uses a
      // missing OAuth configuration to disable login.
      const workerEnv = {}
      if (env?.PRODUCTHUNT_API_TOKEN) {
        workerEnv.PRODUCTHUNT_API_TOKEN = env.PRODUCTHUNT_API_TOKEN
      }
      // If ESA has no waitUntil, wait for the queued cache operations instead.
      const pending = []
      const ctx = {
        waitUntil(promise) {
          if (typeof context?.waitUntil === "function") context.waitUntil(promise)
          else pending.push(Promise.resolve(promise))
        },
      }
      const response = await worker.fetch(request, workerEnv, ctx)
      if (pending.length) await Promise.allSettled(pending)
      return response
    },
  }
}
