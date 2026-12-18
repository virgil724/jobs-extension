Chrome extension (Manifest V3, Vue 3 + Vite) that collects 104.com.tw job listings into a side panel, a table and a map.

- Dependencies are already installed with pnpm (`pnpm install --frozen-lockfile`). Use `pnpm`, never npm or yarn, and keep `pnpm-lock.yaml` consistent.
- Build: `pnpm run build` (runs `vue-tsc --noEmit` then `vite build`). It must pass.
- Unit tests: Vitest. `pnpm test` runs `vitest run`. If `vitest` is not in package.json yet, add it: `pnpm add -D vitest`, a `"test": "vitest run"` script, and tests next to the code as `src/**/*.test.ts`. Keep the default Node environment; do not add jsdom or a browser runner unless a test truly needs the DOM.
- New or changed logic that can run outside the browser (parsing, ID/dedup rules, merging, queues, geocoding helpers) needs Vitest tests. Pass fakes for `chrome.*`, `fetch` and timers instead of the real APIs.
- There is no browser here. Reason carefully about the parts that only run inside Chrome: the content script on 104 pages, the background service worker, `chrome.storage`, and manifest permissions.
- Do not add new extension permissions or host permissions unless the PR description says they are needed.
- `build/` and `node_modules/` are gitignored. Never commit them.
- The merge gate is the build plus `pnpm test` (when a test script exists).
