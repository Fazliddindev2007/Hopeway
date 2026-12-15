# Hopeway Driver Hub — Quick-Onboarding & Document Portal

Mobile-first dark-mode driver onboarding portal inspired by **HOPEWAY DRIVER HUB**. Built for drivers opening links via SMS, Telegram, or Facebook with zero login walls, clean fresh-on-load state, and direct Google Drive + Google Sheets integration.

## Project Structure

```text
.
├── api/
│   └── submit.js                 # Vercel serverless endpoint (POST /api/submit)
├── google-apps-script/
│   └── Code.gs                   # Google Apps Script webhook for Drive + Sheets
├── lib/
│   └── submitHandler.js          # Shared validation, filename formatting & webhook forwarder
├── public/
│   ├── index.html                # Mobile-first dark-mode portal UI
│   ├── styles.css                # Hopeway dark theme styling
│   └── app.js                    # Fresh-init controller, US phone mask, drag/drop & upload
├── .env.example                  # Server-only environment variables template
├── package.json
├── server.js                     # Standalone Node.js / Express server
└── vercel.json                   # Cache-Control & security headers for Vercel
```

## Security Highlights

- **Zero API keys or secrets in the frontend:** `public/app.js` only posts `multipart/form-data` to `/api/submit`.
- **Server-only credentials:** `APPS_SCRIPT_WEBHOOK_URL` and `APPS_SCRIPT_SECRET` live strictly in server environment variables.
- **No cached driver data:** No `localStorage` or `sessionStorage` is used, and `Cache-Control: no-store` headers + `pageshow` state resets guarantee every link open starts completely empty.

---

## 3-Minute Google Sheets + Google Drive Setup

### Step 1: Create Your Drive Folder & Google Sheet (45 seconds)
1. Open **Google Drive** and create a folder (e.g., `Hopeway Driver Applications`).
   - Open the folder and copy its ID from the URL:
     `https://drive.google.com/drive/folders/<DRIVE_FOLDER_ID>`
2. Open **Google Sheets** and create a new spreadsheet (e.g., `Hopeway Driver Leads`).
   - Copy its ID from the URL:
     `https://docs.google.com/spreadsheets/d/<SPREADSHEET_ID>/edit`

### Step 2: Paste & Configure `Code.gs` (60 seconds)
1. Inside your Google Sheet, click **Extensions → Apps Script**.
2. Delete any default code in `Code.gs` and paste the contents of `google-apps-script/Code.gs`.
3. Click **Project Settings** (gear icon on the left) → scroll to **Script Properties** → click **Add script property** for each:
   - `DRIVE_FOLDER_ID` → your Drive folder ID
   - `SPREADSHEET_ID` → your Google Sheet ID
   - `WEBHOOK_SECRET` → a long random secret string (save this for Step 4)
   - `SHEET_NAME` → `Drivers` (optional; defaults to `Drivers` and creates headers automatically)

### Step 3: Deploy as Web App (45 seconds)
1. Click **Deploy → New deployment**.
2. Click the gear icon next to *Select type* → choose **Web app**.
3. Set:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone` *(protected by your `WEBHOOK_SECRET`)*
4. Click **Deploy**, authorize Google Drive & Sheets permissions when prompted, and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).

### Step 4: Run or Deploy the App (30 seconds)

#### Option A: Run with Node.js / Express (Render, Railway, VPS, or Local)
> **Note for 10 MB uploads:** Express (`server.js`) supports the full 10 MB per file limit with no serverless payload cap. (Vercel Hobby/Pro serverless functions cap incoming HTTP request bodies at 4.5 MB.)

1. Install dependencies and configure `.env`:
   ```bash
   npm install
   cp .env.example .env
   ```
2. Edit `.env`:
   ```env
   PORT=3000
   APPS_SCRIPT_WEBHOOK_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
   APPS_SCRIPT_SECRET=the-same-secret-you-put-in-WEBHOOK_SECRET
   ```
3. Start the server:
   ```bash
   npm start
   ```
4. Open `http://localhost:3000`.

#### Option B: Deploy to Vercel
1. Push this folder to GitHub or import into Vercel.
2. Add Environment Variables in Vercel Project Settings:
   - `APPS_SCRIPT_WEBHOOK_URL`
   - `APPS_SCRIPT_SECRET`
3. Deploy — Vercel serves `public/` automatically and routes `POST /api/submit` to `api/submit.js`.
