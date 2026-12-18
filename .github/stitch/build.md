Chrome extension (Manifest V3, Vue 3 + Vite) that collects 104.com.tw job listings into a side panel, a table and a map.

- Dependencies are already installed with pnpm (`pnpm install --frozen-lockfile`). Use `pnpm`, never npm or yarn, and keep `pnpm-lock.yaml` consistent.
- Build: `pnpm run build` (runs `vue-tsc --noEmit` then `vite build`). It must pass.
- There is no automated test suite and no browser here. Reason carefully about the parts that only run inside Chrome: the content script on 104 pages, the background service worker, `chrome.storage`, and manifest permissions.
- Do not add new extension permissions or host permissions unless the PR description says they are needed.
- `build/` and `node_modules/` are gitignored. Never commit them.
- The merge gate is the build above.
