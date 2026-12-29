import { spawnSync } from "node:child_process"
import { access, readdir, rename, rm, stat, writeFile } from "node:fs/promises"
import { join } from "node:path"

const build = spawnSync("pnpm", ["run", "build"], {
  env: { ...process.env, NEWSNOW_ESA_BUILD: "1" },
  stdio: "inherit",
  shell: process.platform === "win32",
})
if (build.error) throw build.error
if (build.status !== 0) process.exit(build.status ?? 1)

const output = "dist/output"
const assets = join(output, "public")
const worker = join(assets, "_worker.js")
const target = join(output, "esa-worker")
await access(join(assets, "index.html"))
await rm(target, { recursive: true, force: true })
const workerStat = await stat(worker)
let entry
if (workerStat.isDirectory()) {
  await rename(worker, target)
  const candidates = ["index.js", "index.mjs"]
  for (const candidate of candidates) {
    try {
      await access(join(target, candidate))
      entry = "./esa-worker/" + candidate
      break
    } catch {}
  }
} else if (workerStat.isFile()) {
  await rename(worker, join(output, "esa-worker.mjs"))
  entry = "./esa-worker.mjs"
}
if (!entry) throw new Error("Nitro worker entry not found; check upstream output layout.")

// Do not publish the Cloudflare worker or platform routing metadata as static assets.
for (const name of ["_routes.json", "_headers", "_redirects", "wrangler.json", "wrangler.jsonc"]) {
  await rm(join(assets, name), { recursive: true, force: true })
}
await writeFile(join(output, "esa-entry.mjs"),
  'import worker from ' + JSON.stringify(entry) + '\n'
  + 'import { createEsaHandler } from "../../adapters/esa/handler.mjs"\n'
  + 'export default createEsaHandler(worker)\n')
await access(join(output, "esa-entry.mjs"))
const entries = await readdir(assets)
if (!entries.includes("index.html")) throw new Error("Missing ESA SPA assets")
console.log("ESA build ready: dist/output/esa-entry.mjs and dist/output/public")
