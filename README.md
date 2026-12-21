# BuKiCuTi
BuKi's city game to grow yourselves and success

## Run locally

Verified with Node 22.22.3, npm 11.15.0, Next.js 16.5.3 and PixiJS 8 on macOS. Desktop browsers come first.

```bash
npm ci
npm run dev
```

Open <http://localhost:3000/>. Stop the dev server before `npm run build`.

| Script | Purpose |
| --- | --- |
| `npm run dev` | Development server on port 3000 |
| `npm run build` | Production build. Stop `npm run dev` first |
| `npm run lint` | ESLint |
| `npm run typecheck` | Generates Next route types, then `tsc --noEmit` |
| `npm run test` | Vitest. Passes with no test files until S1-003 adds them |

`next.config.ts` turns off the Next.js agent-rules and upgrade-reminder options so `next dev` never rewrites [AGENTS.md](AGENTS.md).
