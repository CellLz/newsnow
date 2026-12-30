# NewsNow on Alibaba Cloud ESA (experimental)

The `esa` branch is an experimental adapter for NewsNow's original UI and source fetching.
No GitHub OAuth login, no D1 database, no ECS or Docker server required for this edition.
The original `main` branch and Docker deployments are unaffected.

## Deploy

1. In ESA console go to Edge Computing and AI → KV Storage, create namespace `newsnow`.
   If KV is unavailable, source APIs fall back to live fetching; the KV namespace is recommended.
2. In Functions and Pages, import this GitHub repository and select the `esa` branch.
3. Use Node.js 22 (or newer supported build runtime), pnpm, and the root directory.
   `esa.jsonc` sets the build and installation commands, static output, and worker entry.
4. Deploy and test the preview URL before attaching a production domain.
   Verify the UI, `/api/s?id=baidu`, another source such as `/api/s?id=zhihu`,
   and a second request to confirm KV cache. `/api/enable-login` returns 506 by design.
5. Optional: if you use Product Hunt, configure the environment variable `PRODUCTHUNT_API_TOKEN`.
   Do not configure OAuth secrets.

## Local build

```sh
corepack enable
pnpm install --frozen-lockfile
node --experimental-strip-types --test test/esa-adapter.test.mjs
node scripts/esa-build.mjs
```

Output: `dist/output/public` (static assets) and `dist/output/esa-entry.mjs`
(edge function, imports generated Nitro code). Cloudflare deployment output is kept
out of the public directory. ESA Pages handles SPA fallback.

The exact edge runtime compatibility, code package size, source connectivity and
request limits must be tested in ESA itself. The GitHub check validates a build,
not a live deployment. ESA currently documents limits including 4 outbound fetch
subrequests and 10 seconds gateway wait time; some news sources may fail.
KV failures are treated as cache misses and do not block live source requests.

## Cloudflare fallback

This ESA branch can use the owner's existing Cloudflare NewsNow deployment at
`https://news.lxy0.com` as a secondary news provider. GitHub Trending, V2EX and
Hacker News prefer Cloudflare; other sources use ESA first and automatically
try Cloudflare for network errors, empty or invalid item lists and deadline
failures. Successful items use the existing ESA KV cache; if both fail, stale
KV data is returned when it exists. The frontend and Cloudflare deployment
itself do not change.

Both providers are subject to a short per-attempt deadline to stay within ESA's
gateway wait time. A multi-request source can still hit ESA's subrequest limit.
The fallback only detects explicit failure, unusable/empty results and timeouts,
not every possible stale or incomplete result. The backup may return its own
cached data. Check live ESA logs for `served by cloudflare` or `served by esa`
and the failed-provider messages. The API's fresh fetch response also includes
`info.provider`. The fixed backup origin is configured in
`server/adapters/esa-fallback.ts`; the loop-prevention request header prevents
an ESA fallback for requests already marked as a backup call. No reverse
Cloudflare-to-ESA fallback is configured.

## Keep in sync

Keep `main` unmodified and use GitHub's Sync fork first.
Then merge the new main into esa, ideally in a temporary branch and review
the ESA build check before updating the production deployment.

```sh
git fetch origin
git switch esa
git merge origin/main
node scripts/esa-build.mjs
git push origin esa
```

Do not force-push over conflicts. The `esa-check.yml` workflow runs on the esa
branch and PRs targeting it. A scheduled GitHub workflow must reside on the
default branch; no scheduled workflow is added to main in this initial adapter
so the upstream-only branch remains untouched.

ESA docs:
- https://help.aliyun.com/zh/edge-security-acceleration/esa/user-guide/build-pages
- https://help.aliyun.com/zh/edge-security-acceleration/esa/user-guide/edge-storage-api
- https://help.aliyun.com/zh/edge-security-acceleration/esa/user-guide/edge-function
