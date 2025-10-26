# Recipe Finder & Meal Planner

Full-stack demo that pairs a Vite/React + Tailwind client with an Express API. Recipes are fetched live from the Spoonacular REST API, while saved meal plans stay in a lightweight JSON datastore on the server. The UI lets you search curated dishes, click tags to rerun the search, expand full cooking instructions on demand, open the recipe on Spoonacular, and manage weekly meal plans with CRUD actions backed by the Node API.

## How it works

- **Live recipe search:** the frontend calls the Node API, which proxies Spoonacular’s `complexSearch` endpoint, normalizes the payload (nutrition, tags, instructions), and streams it back to the UI.
- **Instruction toggles:** each recipe card fetches the Spoonacular detail route only when you expand the text; the result is cached client-side until you collapse it again.
- **Tag-driven filters:** clicking a green tag rewrites the filter bar and triggers a fresh API search so you can explore related cuisines or diets quickly.
- **Meal-plan storage:** create, update, and delete plans; the Express server writes them into `backend/data/db.json`, computes aggregates for the dashboard, and returns them via `/api/meal-plans` and `/api/dashboard`.
- **Bootstrap script:** `start.ps1` checks for Node/npm, installs dependencies, and launches both servers in dedicated terminals for easy demos or grading.

## Project Layout

| Path | Description |
| --- | --- |
| `frontend/` | React app (Vite) styled with Tailwind; fetches data from the Node API. |
| `backend/` | Express server that proxies to Spoonacular for recipes and stores meal plans in `backend/data/db.json`. |
| `start.ps1` | Helper script that checks Node/npm, installs dependencies, and launches both apps in their own terminals. |

## Prerequisites

- Node.js 18+ (includes npm)
- PowerShell (for the provided startup script, optional)

## Spoonacular API key

The recipe catalogue calls the Spoonacular API. Set the API key before starting the backend (or the helper script will inherit it):

```powershell
# PowerShell / Windows
$env:SPOONACULAR_API_KEY="your-key-here"

# macOS / Linux shells
export SPOONACULAR_API_KEY="your-key-here"
```

The code ships with a demo key for quick verification, but you should override it with your own key for production or classroom submissions.

## Getting Started

### 1. One-command startup (recommended on Windows)

```powershell
cd <project-root>
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

What the script does:
1. Verifies `node` and `npm` are available.
2. Installs dependencies inside `backend/` and `frontend/` if `node_modules` are missing (skip with `-SkipInstall`).
3. Opens two new PowerShell windows running `npm run dev` for the API and the React client.

### 2. Manual startup (any OS)

```bash
# Terminal 1 - API
cd backend
npm install
npm run dev

# Terminal 2 - Frontend
cd frontend
npm install
npm run dev
```

The frontend expects the API at `http://localhost:5000/api`. To point it elsewhere, create a `.env` in `frontend/`:

```bash
VITE_API_URL=https://your-domain.example.com/api
```

## Available Scripts

| Location | Command | Purpose |
| --- | --- | --- |
| `backend/` | `npm run dev` | Starts Express with `nodemon` on port 5000. |
|  | `npm start` | Starts Express without auto-reload (production style). |
|  | `npm run smoke` | Launches the API on an ephemeral port and hits `/api/health` to validate the datastore. |
| `frontend/` | `npm run dev` | Starts Vite dev server with hot reload (default port 5173). |
|  | `npm run build` | Produces a production bundle in `frontend/dist/`. |
|  | `npm run preview` | Serves the built bundle locally for final checks. |

## API Overview

All endpoints are prefixed with `/api` (configurable through the proxy/env). Responses are JSON.

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Quick status + counts (used by the smoke test). |
| `GET` | `/api/recipes` | Proxies Spoonacular’s search with optional `search`, `tag`, and `maxCalories` filters. |
| `GET` | `/api/recipes/:id` | Fetches detailed recipe info from Spoonacular. |
| `GET` | `/api/meal-plans` | Lists saved plans; add `?day=Monday` to filter. |
| `GET` | `/api/meal-plans/:id` | Fetches one plan for editing. |
| `POST` | `/api/meal-plans` | Creates a plan (requires at least one meal slot). |
| `PUT` | `/api/meal-plans/:id` | Updates an existing plan. |
| `DELETE` | `/api/meal-plans/:id` | Removes a plan. |
| `GET` | `/api/dashboard` | Totals, average calories, top tags, and upcoming meals for the UI hero. |

Meal-plan data is stored in `backend/data/db.json`. You can seed new plans by editing that file while the server is stopped; recipes always come from Spoonacular.

## Frontend Notes

- Built with React 19 and Vite.
- Tailwind CSS handles the dark "classic" look (config in `frontend/tailwind.config.js`).
- API access is centralized in `frontend/src/lib/api.js`, which respects the `VITE_API_URL` override and throws friendly errors.
- `frontend/src/App.jsx` contains all major UI sections, handles debounced filters, caches expanded instructions, wires tag-click search, and coordinates planner CRUD actions.

## Testing & Verification

| Area | Command | What it verifies |
| --- | --- | --- |
| Backend | `cd backend && npm run smoke` | Boots the API, hits `/api/health`, and exits—useful for CI or quick checks. |
| Frontend | `cd frontend && npm run build` | Ensures the React bundle compiles with Tailwind/PostCSS. |

Feel free to extend the smoke test, add unit tests, or wire the two apps into a single deployment if needed. The current JSON datastore keeps setup light while still showing real API/database interactions.
