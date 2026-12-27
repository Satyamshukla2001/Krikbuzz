# Krikbuzz Live
Krikbuzz Live is a React-powered cricket match centre with live ball-by-ball updates, predictions, fan chat and scorebook Q&A.

## Run locally
Install Node 24+, then run `pnpm install` and `pnpm dev`. Open http://localhost:5173. The dev command starts the API/WebSocket server and the Vite React frontend together.

For production, run `pnpm build`, then `pnpm run server` and open http://localhost:3000. `pnpm start` builds the frontend and starts the server in one command.

Env: `PORT`, `SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DB` (SQLite path), `LLM_API_KEY`, `LLM_MODEL`, `LLM_URL` (OpenAI-compatible; default Groq at `https://api.groq.com/openai/v1/chat/completions`). Set the API key and model in `.env` to enable AI commentary, question classification and chat moderation. Without a key, the match remains live with template commentary, word-list moderation and deterministic score answers.
The demo simulator delivers one ball every 12 seconds.
Deploy to a host with WebSockets and a persistent disk (point `DB` at it).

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
1. Install Node 24+, then File > Open Folder > `krikbuzz`.
2. Terminal > New Terminal, run `pnpm install`.
3. Edit `.env` (copy `.env.example` if it is missing). LLM fields are optional.
4. Run `pnpm dev` and open http://localhost:5173.
5. Tests: with the server running, run `pnpm test` in a second terminal.
