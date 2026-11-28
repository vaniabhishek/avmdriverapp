# SUPABASE & DEPLOYMENT SETUP — ANSHUL - DRIVE APP

## 1. Supabase Setup (PostgreSQL + Private Storage)

1. Create a new **Supabase** project (recommended region: **Mumbai `ap-south-1`** for lowest school latency).
2. In Supabase Dashboard → **Storage**, create a **Private Bucket** named `anshul-drive-private` (ensure **Public bucket** is OFF).
3. Copy your credentials from Supabase Dashboard → **Project Settings**:
   - **Database Connection String** (Transaction/Session Pooler or Direct URI) → `DATABASE_URL`
   - **Project URL** → `SUPABASE_URL`
   - **Service Role Key** (kept strictly on backend server, NEVER in Flutter APK) → `SUPABASE_SERVICE_ROLE_KEY`

## 2. Backend Setup & Database Migration

```bash
cd backend
cp .env.example .env
# Edit .env with your Supabase DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, JWT_SECRET, and BOOTSTRAP_ADMIN_KEY

npm install
npm run db:migrate
npm run db:seed
npm run typecheck
npm test
npm run build
npm start
```

*(Alternatively, you can also run `database/schema/supabase_full_setup.sql` inside the Supabase SQL Editor, then run `npm run db:seed` in `backend/` to create the initial hashed Admin user.)*

## 3. Hosting the Backend Live on Render (HTTPS)

1. Go to **Render Dashboard** → **New +** → **Blueprint** (or **Web Service**).
2. Connect your GitHub repository: `vaniabhishek/avmdriverapp` (`main` branch).
   - If using **Blueprint**, Render reads [render.yaml](file:///d:/02%20Project%20-%20VIBE%20CODING/Anshul%20Drive%20App/render.yaml) automatically.
   - If using **Web Service** manually:
     - **Root Directory:** `backend`
     - **Build Command:** `npm ci && npm run build`
     - **Start Command:** `npm start`
     - **Health Check Path:** `/api/v1/health`
3. Add these **Environment Variables** in Render:
   - `NODE_ENV` = `production`
   - `DATABASE_URL` = your Supabase Postgres URI (`aws-0-ap-northeast-1.pooler.supabase.com:6543`)
   - `DATABASE_SSL` = `true`
   - `STORAGE_PROVIDER` = `supabase`
   - `SUPABASE_URL` = `https://xafbwrrevqbgfgdyxayj.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` = your **`sb_secret_...` / `service_role`** key (NOT `sb_publishable_...`!)
   - `SUPABASE_STORAGE_BUCKET` = `anshul-drive-private`
   - `JWT_SECRET` = strong 32+ char random string
4. After deploy succeeds, open `https://<your-render-service>.onrender.com/api/v1/health` and confirm `"status": "ok"`.

## 4. Flutter Android APK Build

```bash
cd mobile
flutter pub get
flutter analyze
flutter test

# Debug APK pointing to local backend on Android Emulator:
flutter build apk --debug

# Release APK pointing to your HTTPS production backend:
flutter build apk --release --dart-define=API_BASE_URL=https://api.yourdomain.com/api/v1
```
