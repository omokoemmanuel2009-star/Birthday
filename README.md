# 🎂 Couple Birthday Website

A private birthday website: a photo slideshow and gallery with background music,
behind a login page. There is **no sign-up**. Only two accounts exist:

| Who | Username | Password | What they see |
|---|---|---|---|
| Birthday boy | `Birthdayboy` | `Iloveyou` | The birthday page: message, slideshow, photo gallery, background music |
| Girlfriend (admin) | `Birthdaygirl` | `ForeverYours` | The admin panel: add/remove photos & music, edit captions and the birthday message, preview his page |

Usernames are not case-sensitive; passwords are.

> **Change the admin password before sharing the site.** Set the `ADMIN_PASSWORD`
> environment variable (see below) so he can't guess it from this README.

## Run it

Requires Node.js 22 or newer.

```bash
npm install
npm start
```

Then open http://localhost:3000.

## Settings (environment variables)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `Birthdaygirl` / `ForeverYours` | Admin login |
| `VIEWER_USERNAME` / `VIEWER_PASSWORD` | `Birthdayboy` / `Iloveyou` | Birthday boy login |
| `SESSION_SECRET` | random each start | Set this so logins survive restarts |
| `COOKIE_SECURE` | `false` | Set to `true` when served over HTTPS |
| `SUPABASE_URL` / `SUPABASE_SECRET_KEY` | not set | Store photos, songs and data in Supabase instead of on disk (needed on free hosts) |
| `SUPABASE_BUCKET` | `birthday-site` | Supabase Storage bucket name (created automatically) |
| `STORAGE_DIR` | project folder | Without Supabase: where `data/` and `uploads/` are kept |

Example:

```bash
ADMIN_PASSWORD="something-secret" SESSION_SECRET="long-random-string" npm start
```

## How it works

- **Login page** (`/`) – one form for both people; each is sent to their own page.
- **Admin panel** (`/admin`) – upload many photos at once (JPG/PNG/GIF/WEBP, 20 MB each)
  with an optional caption, edit or remove photos; upload videos (MP4/MOV/WEBM, 45 MB each)
  with captions; upload/remove songs
  (MP3/M4A/WAV/OGG, 45 MB each); edit the heading and message. "Preview his page"
  shows exactly what he'll see.
- **Birthday page** (`/gallery`) – starts with a gift to tap (browsers only allow music
  after a tap), then confetti, the message, an auto-playing slideshow, a polaroid
  gallery with full-screen view, a videos section (the music pauses while a video plays), and a floating music player. One song loops; several
  play as a shuffled playlist.
- Photos, videos, songs and `db.json` (message, captions, lists) are stored in a private Supabase
  Storage bucket when Supabase is configured, otherwise in `uploads/` and `data/`.
  Uploaded files can only be loaded by someone who is logged in.

## Free hosting: Render + Supabase

Render runs the website for free; Supabase stores the photos, songs and message for free
(Render's free plan forgets uploaded files whenever it restarts, so they can't live there).

**Free-plan catches:** Render puts the site to sleep after ~15 minutes with no visitors, so
the next visit can take up to a minute to load. Supabase pauses a free project after about
a week with no activity; nothing is deleted. If the site stops loading, open the Supabase
dashboard and click **Restore project**, then on Render choose **Manual Deploy → Restart**.

### 1. Supabase (storage)

1. Sign up at https://supabase.com and click **New project**. Pick any name, a database
   password (you won't need it again) and the nearest region.
2. When it's ready, open **Project Settings → API Keys** and copy:
   - the **Project URL** (looks like `https://abcd1234.supabase.co`). It may be shown under
     **Project Settings → Data API** or on the project's home page instead.
   - a **secret key** (starts with `sb_secret_`). If you only see legacy keys, use the
     **service_role** key. Keep this key private: it gives full access to the project.

You don't need to create anything else; the site creates its private storage bucket itself.

### 2. Render (website)

**Quickest way:** this repository includes `render.yaml`, which already holds the Supabase
URL and all other settings. On Render click **New → Blueprint**, pick this repository, and
fill in the two values it asks for: `SUPABASE_SECRET_KEY` and `ADMIN_PASSWORD`. Then click
**Apply**. Or set it up by hand:


1. Sign up at https://render.com with GitHub and click **New → Web Service**.
2. Pick this repository and the branch that holds the code.
3. Set **Language** `Node`, **Build Command** `npm install`, **Start Command** `npm start`,
   and choose the **Free** instance type.
4. Under **Environment Variables** add:

   | Key | Value |
   |---|---|
   | `SUPABASE_URL` | the Project URL from Supabase |
   | `SUPABASE_SECRET_KEY` | the secret key from Supabase |
   | `ADMIN_PASSWORD` | her own secret password |
   | `SESSION_SECRET` | any long random text |
   | `COOKIE_SECURE` | `true` |

5. Click **Deploy Web Service**. When the log shows
   `storage: Supabase bucket "birthday-site"`, open the `https://….onrender.com` link at the
   top of the page.

If the log says it can't open the bucket, the URL or key is wrong: fix the variable and redeploy.

## Paid hosting with a disk (e.g. Railway)

Instead of Supabase you can use any Node.js host with a persistent disk: set `STORAGE_DIR`
to the disk's mount path (e.g. a Railway volume mounted at `/data`), plus `ADMIN_PASSWORD`,
`SESSION_SECRET` and `COOKIE_SECURE=true`.
