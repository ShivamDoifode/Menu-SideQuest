# Sidequest

Minimal, time-aware mess menu viewer with `.env` code-protected Excel/CSV uploads, separate **Veg & Non-Veg** and **Special** sections, Today/Tomorrow home view with full-menu toggle, and Light / Dark / Forest themes via daisyUI.

## Environment Variables

Configure these in `.env` locally or in your hosting provider's dashboard:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `UPLOAD_CODE` | Yes | — | Secret access code required to upload a new Excel/CSV file |
| `PORT` | No | `3000` | Port to listen on (automatically provided by most hosts) |
| `DATA_DIR` | No | `./data` | Directory where parsed `menu.json` is saved |
| `MENU_FILE` | No | `$DATA_DIR/menu.json` | Optional explicit path for the stored menu JSON |

## Run Locally

```bash
npm install
cp .env.example .env
# Edit .env and set UPLOAD_CODE
npm start
```

Open `http://localhost:3000`.

## Deploy

> **Storage note:** Uploaded menus are parsed into `menu.json` inside `DATA_DIR`. Use a host with a persistent volume/disk so uploads survive restarts and redeploys.

### 1. Docker (VPS / Coolify / Dokploy / Fly.io)
```bash
docker build -t sidequest .
docker run -d \
  -p 3000:3000 \
  -e UPLOAD_CODE="your-secret-code" \
  -v sidequest_data:/app/data \
  --name sidequest \
  sidequest
```

### 2. Render
1. Push this repo to GitHub/GitLab.
2. Create a new **Blueprint** (uses `render.yaml`) or **Web Service** (`npm ci --omit=dev` / `node server.js`).
3. Set `UPLOAD_CODE` in Render's Environment settings.
   - `render.yaml` mounts a 1 GB persistent disk at `/var/data` (`DATA_DIR=/var/data`). If you deploy on Render's free tier without a disk, remove the `disk:` block in `render.yaml` (note that uploaded menus will reset when the free instance spins down).

### 3. Railway
1. Connect the repo in Railway.
2. Add a **Volume** mounted at `/data`.
3. Set environment variables:
   - `UPLOAD_CODE=your-secret-code`
   - `DATA_DIR=/data`

### 4. VPS with PM2 / systemd
```bash
npm ci --omit=dev
UPLOAD_CODE="your-secret-code" node server.js
```
