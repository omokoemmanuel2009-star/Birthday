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

## Hosting

Any host that runs Node.js and keeps files on disk works (a small VPS, Render or
Railway with a persistent disk, etc.). Keep `uploads/` and `data/` on persistent
storage, otherwise uploaded photos disappear on redeploy. Serve it over HTTPS and set
`COOKIE_SECURE=true`.
