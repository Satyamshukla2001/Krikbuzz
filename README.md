# Krikbuzz Live
Krikbuzz Live is a cricket match centre with a React frontend and a Node.js backend. Follow ball-by-ball updates, make over predictions, chat with other fans and ask questions about the scorebook.

## Requirements
- Node.js 24 or newer
- pnpm

## Develop locally
1. Install dependencies with `pnpm install`.
2. Copy `.env.example` to `.env` and set any desired configuration.
3. Run `pnpm dev`.
4. Open http://localhost:5173.

`pnpm dev` starts both the Node API/WebSocket server on port 3000 and the Vite React dev server on port 5173. Vite proxies API and WebSocket requests to the backend.

## Build and run
Run `pnpm start` to build the frontend and serve it with the Node server at http://localhost:3000. To run the steps separately, use `pnpm build` followed by `pnpm run server`.

## Configuration
Supported environment variables: `PORT`, `SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DB` (SQLite file path), `LLM_API_KEY`, `LLM_MODEL`, and `LLM_URL` (OpenAI-compatible API; defaults to Groq at `https://api.groq.com/openai/v1/chat/completions`).

Set both `LLM_API_KEY` and `LLM_MODEL` to enable AI commentary, question classification and chat moderation. Without them, the match uses template commentary, word-list moderation and deterministic score answers. The demo simulator delivers one ball every 12 seconds.

Deploy to a host that supports a long-running Node.js process, WebSockets and persistent storage for SQLite. Vercel's standard serverless deployment is not compatible with this server architecture.

## Tests
Start the app with `pnpm dev` or `pnpm start`, then run `pnpm test` in another terminal. The contract tests use `http://localhost:3000` by default; set `BASE` to override it.

## API endpoints
- `GET /api/health`, `GET /api/matches`, `GET /api/matches/demo/balls?since=<seq>`, and `GET /api/matches/demo/leaderboard`
- `POST /api/auth/signup`, `POST /api/auth/login`
- `POST /api/matches/demo/predictions`, `/chat`, `/ask`, and `/simulate` (admin only); authenticated requests use `Authorization: Bearer <token>`
- WebSocket: `/ws?matchId=demo&since=<seq>` for ordered replay followed by live ball events

## Walkthrough answers
- **Missed balls:** every ball has a `seq`. On reconnect the server sends `seq > since`, then live ones, with no async gap between.
- **No invented stats:** for Q&A the LLM only classifies; code computes from stored balls. Commentary with unknown digits or number words is discarded. (This does not catch every false wording.)
- **At 100,000 fans:** the single process breaks first (sockets, fan-out CPU, memory). Next: several WebSocket nodes behind Redis pub/sub, one simulator, Postgres, replay served from cache.

## Assumptions
Overs are numbered from 1. "3 for the next one" means an adjacent bucket. Predictions are open only for the next unstarted over.

## Not built
Redis scaling, innings summary, push, PWA, voice.

## Run in VS Code
1. Open the project folder in VS Code.
2. Run `pnpm install` in the integrated terminal.
3. Copy `.env.example` to `.env` and edit configuration if needed. LLM settings are optional.
4. Run `pnpm dev` and open http://localhost:5173.
5. To debug the production server with F5, the launch task builds the frontend before starting Node.
