import { $fetch } from "ofetch"
import { isEsaRuntime } from "../adapters/esa-cache"

export const myFetch = $fetch.create({
  headers: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  },
  timeout: 10000,
  retry: 3,
  onRequest({ options }) {
    if (isEsaRuntime()) {
      options.timeout = Math.min(options.timeout ?? 4000, 4000)
      options.retry = 0
    }
  },
})
