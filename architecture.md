# Krikbuzz Live Architecture

## Overview

Krikbuzz Live is a single-process Node.js application with a React/Vite frontend, an HTTP API, a WebSocket live feed, and SQLite persistence. The same Node server serves the production frontend and API. During development, Vite serves the frontend separately and proxies backend requests.

## Components

```mermaid
flowchart LR
    Browser["Browser<br/>React app"]
    Vite["Vite dev server<br/>:5173"]
    Node["Node.js server<br/>:3000"]
    API["HTTP API"]
    WS["WebSocket endpoint<br/>/ws"]
    Sim["Match simulator<br/>one ball / 12 seconds"]
    DB[("SQLite database")]
    LLM["Optional OpenAI-compatible LLM"]

    Browser -->|Development assets| Vite
    Vite -->|/api proxy| API
    Vite -->|/ws proxy| WS
    Browser -->|Production assets, API and WebSocket| Node
    Node --> API
    Node --> WS
    Sim -->|Persist ball and score| DB
    Sim -->|Broadcast events| WS
    API <--> DB
    Sim -.->|Commentary| LLM
    API -.->|Moderation and question classification| LLM
```

## Frontend

- `src/main.jsx` mounts the React application.
- `src/App.jsx` manages match display, authentication, predictions, chat, Q&A, and the WebSocket connection.
- `src/style.css` contains the responsive interface styles.
- `vite.config.js` configures the development server and proxies `/api` and `/ws` to the Node server.
- `pnpm build` creates the production bundle in `dist/`. The Node server serves these built files.

The browser receives ordered ball events and reconnects using the last seen sequence number, allowing the server to replay missed balls.

## Backend and data flow

`server.js` owns the HTTP server, API routes, WebSocket server, simulator, optional LLM calls, and SQLite access.

1. The simulator creates a delivery every 12 seconds, writes it to SQLite, then broadcasts it to connected clients.
2. Commentary is generated asynchronously when an LLM is configured; otherwise the simulator's template commentary remains.
3. When an over closes, prediction points are calculated from the stored deliveries and the leaderboard can be refreshed.
4. Authenticated fans can submit predictions and chat messages. Admin-only simulation is available through the API.
5. The Q&A endpoint uses the LLM, when configured, only to classify supported question types. Code computes the scorebook answer from stored deliveries.

SQLite tables:

| Table | Purpose |
| --- | --- |
| `users` | Fan accounts, password hashes and roles |
| `balls` | Ordered delivery events and serialized score data |
| `preds` | One prediction per user, match cycle, innings and over |
| `chat` | Persisted fan messages |

Passwords are hashed with Node's `scrypt`; sessions are bearer tokens signed with the `SECRET` environment variable. The initial admin account can be configured with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

## Runtime and deployment

The application requires Node.js 24 or newer. Development uses `pnpm dev`; production uses `pnpm start` to build the frontend and start the server.

The backend is a long-running process that opens a WebSocket server, runs a timer-driven simulator, and stores state in SQLite. Production hosting must support persistent Node.js processes, WebSockets, and persistent disk storage for the database. Standard Vercel serverless deployments do not provide the runtime model this architecture expects.

Configure secrets and optional LLM settings through environment variables; keep `.env` and database files out of source control.
