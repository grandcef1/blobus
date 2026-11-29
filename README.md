# Blobus

Blobus is a web app for learning English with an AI tutor. It runs one-to-one lessons and live
practice across conversation, grammar and interview prep, in a dialogue tuned to the learner's level.

## Stack

- Frontend: React 19, TypeScript, Vite, Tailwind CSS 4, Framer Motion, i18next, Zustand, TanStack Query
- Backend: Node.js and Express in TypeScript; Supabase for Postgres, Auth and Storage; OpenRouter for LLM calls
- Tests: Vitest and React Testing Library
- Deploy: Vercel (static frontend and a serverless API entry in `api/`)

## Requirements

- Node.js version from `.nvmrc` (currently 24)
- Docker (used by the local Supabase stack)
- Supabase CLI, run through `npx supabase`

## Setup

```sh
npm ci
npx supabase start
npx supabase db reset
```

Create `.env` from `.env.example` and fill in the values. Server-only keys (Supabase secret key,
OpenRouter key) live only in the server runtime and must never be put into `VITE_*` variables or
shipped to the browser.

## Scripts

| Script                 | What it does                                                  |
| ---------------------- | ------------------------------------------------------------- |
| `npm run dev`          | Start the Vite dev server                                     |
| `npm run dev:server`   | Start the Express API in watch mode                           |
| `npm run build`        | Typecheck, build the frontend, prerender and build the server |
| `npm run preview`      | Preview the production build                                  |
| `npm run lint`         | Run ESLint                                                    |
| `npm run typecheck`    | Run `tsc -b` over the app and node projects                   |
| `npm test`             | Run hermetic unit tests (no local stack required)             |
| `npm run test:db`      | Run database tests against a running local Supabase stack     |
| `npm run test:watch`   | Run unit tests in watch mode                                  |
| `npm run check:bundle` | Check the production bundle budget                            |
| `npm run format`       | Format the repository with Prettier                           |
| `npm run og`           | Generate Open Graph images                                    |

## Gates

`npm run lint && npm run typecheck && npm test && npm run build && npm run check:bundle`

## Project structure

- `src/` — frontend application: components, pages, hooks, stores, API adapters and i18n dictionaries
- `server/` — Express backend: routes, services and validation
- `api/` — serverless entry point used by Vercel
- `supabase/` — local stack configuration and migrations
- `scripts/` — build, prerender and maintenance scripts
- `public/` — static assets

## Tests

`npm test` runs hermetic unit tests. They do not read `.env`, do not start a server and do not touch a
database; frontend environment variables are fixed to their defaults in `vitest.config.ts`. Database
tests that need a live local stack are excluded from this run.

`npm run test:db` runs only those database tests against a running local Supabase stack
(`npx supabase start`). They fail when the stack is unavailable instead of being skipped.
