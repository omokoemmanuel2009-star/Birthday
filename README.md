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

Requires Node.js 18 or newer.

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
| `STORAGE_DIR` | project folder | Where `data/` and `uploads/` are kept; point at a persistent volume when hosting |

Example:

```bash
ADMIN_PASSWORD="something-secret" SESSION_SECRET="long-random-string" npm start
```

## How it works

- **Login page** (`/`) – one form for both people; each is sent to their own page.
- **Admin panel** (`/admin`) – upload many photos at once (JPG/PNG/GIF/WEBP, 25 MB each)
  with an optional caption, edit or remove photos; upload/remove songs
  (MP3/M4A/WAV/OGG, 50 MB each); edit the heading and message. "Preview his page"
  shows exactly what he'll see.
- **Birthday page** (`/gallery`) – starts with a gift to tap (browsers only allow music
  after a tap), then confetti, the message, an auto-playing slideshow, a polaroid
  gallery with full-screen view, and a floating music player. One song loops; several
  play as a shuffled playlist.
- Photos and songs are stored in `uploads/`, everything else in `data/db.json`.
  Uploaded files can only be loaded by someone who is logged in.

## Hosting (Railway)

1. Sign in at https://railway.com with GitHub, then **New Project → Deploy from GitHub repo**
   and pick this repository (and this branch, if it isn't merged into `main`).
2. In the service, open the **Variables** tab and add:
   - `ADMIN_PASSWORD` = her secret password
   - `SESSION_SECRET` = any long random text
   - `COOKIE_SECURE` = `true`
   - `STORAGE_DIR` = `/data`
3. Add a **Volume** to the service (right-click the service or use the command palette)
   with mount path `/data`. This is where photos and songs are stored; without it they
   are lost on every redeploy.
4. In **Settings → Networking**, click **Generate Domain** to get the public link.

Railway runs `npm install` and `npm start` automatically. Any other Node.js host works the
same way, as long as `STORAGE_DIR` points at persistent storage.
