const express = require('express');
const session = require('express-session');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { createStore } = require('./storage');

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------
const PORT = process.env.PORT || 3000;

// The only two accounts that exist. There is no sign-up.
const USERS = {
  viewer: {
    username: process.env.VIEWER_USERNAME || 'Birthdayboy',
    password: process.env.VIEWER_PASSWORD || 'Iloveyou',
    role: 'viewer',
  },
  admin: {
    username: process.env.ADMIN_USERNAME || 'Birthdaygirl',
    password: process.env.ADMIN_PASSWORD || 'ForeverYours',
    role: 'admin',
  },
};

const ROOT = __dirname;
// Without Supabase, files are kept under STORAGE_DIR (default: this folder).
const STORAGE_DIR = process.env.STORAGE_DIR ? path.resolve(process.env.STORAGE_DIR) : ROOT;
const store = createStore(STORAGE_DIR);
const TMP_DIR = path.join(os.tmpdir(), 'bday-uploads');
fs.mkdirSync(TMP_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Site data (message, captions, photo and song lists), kept in memory and
// saved to the store after every change.
// ---------------------------------------------------------------------------
const DEFAULT_DB = {
  settings: {
    title: 'Happy Birthday, My Love',
    message: 'Every picture here is a memory I treasure with you. ❤️',
  },
  images: [],
  videos: [],
  music: [],
};

let db;

function withDefaults(saved) {
  const base = JSON.parse(JSON.stringify(DEFAULT_DB));
  if (!saved) return base;
  return { ...base, ...saved, settings: { ...base.settings, ...saved.settings } };
}

// Saves run one after another so an older save never overwrites a newer one.
let saveChain = Promise.resolve();
function saveDb() {
  const snapshot = JSON.parse(JSON.stringify(db));
  saveChain = saveChain.catch(() => {}).then(() => store.writeDb(snapshot));
  return saveChain;
}

// ---------------------------------------------------------------------------
// Uploads
// ---------------------------------------------------------------------------
const IMAGE_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
};
const VIDEO_TYPES = {
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/x-m4v': '.m4v',
  'video/webm': '.webm',
};
const AUDIO_TYPES = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/wave': '.wav',
  'audio/ogg': '.ogg',
  'audio/webm': '.webm',
};

// Pick a safe extension from the MIME type, falling back to the original
// file's extension (some browsers report odd MIME types for audio files).
function extensionFor(file, types) {
  if (types[file.mimetype]) return types[file.mimetype];
  const ext = path.extname(file.originalname).toLowerCase();
  return Object.values(types).includes(ext) || (ext === '.jpeg' && types['image/jpeg']) ? ext : null;
}

function makeUploader(types, maxMb) {
  return multer({
    storage: multer.diskStorage({
      destination: TMP_DIR,
      filename: (req, file, cb) => {
        cb(null, crypto.randomBytes(16).toString('hex') + extensionFor(file, types));
      },
    }),
    limits: { fileSize: maxMb * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
      if (extensionFor(file, types)) return cb(null, true);
      cb(new Error(`Unsupported file type: ${file.originalname}`));
    },
  });
}

// Supabase's free plan accepts files up to 50 MB, so stay under that.
const uploadImages = makeUploader(IMAGE_TYPES, 20).array('images', 30);
const uploadMusic = makeUploader(AUDIO_TYPES, 45).array('music', 10);
const uploadVideos = makeUploader(VIDEO_TYPES, 45).array('videos', 10);

// Move freshly uploaded temp files into the store, one at a time.
// Always cleans up the temp files; on failure, also removes any that made it in.
async function storeUploads(kind, files) {
  const done = [];
  try {
    for (const f of files) {
      await store.saveFile(kind, f.filename, f.path, f.mimetype);
      done.push(f);
    }
  } catch (err) {
    await Promise.all(done.map((f) => store.removeFile(kind, f.filename).catch(() => {})));
    throw err;
  } finally {
    await Promise.all(files.map((f) => fsp.rm(f.path, { force: true })));
  }
}

// Lets async route handlers report errors as JSON.
const wrap = (fn) => (req, res, next) =>
  fn(req, res, next).catch((err) => {
    console.error(err);
    res.status(500).json({ error: err.message || 'Something went wrong.' });
  });

// Run a multer middleware and turn its errors into JSON responses.
function handleUpload(uploader) {
  return (req, res, next) => {
    uploader(req, res, (err) => {
      if (!err) return next();
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'File is too large.' : err.message;
      res.status(400).json({ error: msg });
    });
  };
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.use(
  session({
    name: 'bday.sid',
    secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.COOKIE_SECURE === 'true',
      maxAge: 1000 * 60 * 60 * 24 * 30, // 30 days
    },
  })
);

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function requireLogin(req, res, next) {
  if (req.session.user) return next();
  if (req.accepts('html') && !req.path.startsWith('/api')) return res.redirect('/');
  res.status(401).json({ error: 'Please log in.' });
}

function requireAdmin(req, res, next) {
  if (req.session.user && req.session.user.role === 'admin') return next();
  if (req.accepts('html') && !req.path.startsWith('/api')) return res.redirect('/');
  res.status(403).json({ error: 'Admins only.' });
}

const page = (name) => path.join(ROOT, 'public', name);
const homeFor = (user) => (user.role === 'admin' ? '/admin' : '/gallery');

// ----- Pages -----
app.get('/', (req, res) => {
  if (req.session.user) return res.redirect(homeFor(req.session.user));
  res.sendFile(page('login.html'));
});
app.get('/gallery', requireLogin, (req, res) => res.sendFile(page('gallery.html')));
app.get('/admin', requireAdmin, (req, res) => res.sendFile(page('admin.html')));

app.use('/css', express.static(path.join(ROOT, 'public', 'css')));
app.use('/js', express.static(path.join(ROOT, 'public', 'js')));

// Uploaded media is only visible to logged-in users.
app.get('/media/:kind/:file', requireLogin, wrap(async (req, res) => {
  const { kind, file } = req.params;
  if (!['images', 'videos', 'music'].includes(kind) || !/^[a-f0-9]{32}\.[a-z0-9]{2,5}$/.test(file)) {
    return res.sendStatus(404);
  }
  await store.send(kind, file, res);
}));

// ----- Auth -----
// Very small brute-force guard: max 10 failed attempts per IP per 15 minutes.
const failures = new Map();
function tooManyFailures(ip) {
  const entry = failures.get(ip);
  if (!entry) return false;
  if (Date.now() - entry.first > 15 * 60 * 1000) {
    failures.delete(ip);
    return false;
  }
  return entry.count >= 10;
}
function recordFailure(ip) {
  const entry = failures.get(ip);
  if (!entry || Date.now() - entry.first > 15 * 60 * 1000) {
    failures.set(ip, { count: 1, first: Date.now() });
  } else {
    entry.count += 1;
  }
}

app.post('/api/login', (req, res) => {
  const ip = req.ip;
  if (tooManyFailures(ip)) {
    return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
  }
  const { username = '', password = '' } = req.body || {};
  const user = Object.values(USERS).find(
    (u) => u.username.toLowerCase() === String(username).trim().toLowerCase()
  );
  if (!user || !safeEqual(password, user.password)) {
    recordFailure(ip);
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  failures.delete(ip);
  req.session.regenerate((err) => {
    if (err) return res.status(500).json({ error: 'Could not log in.' });
    req.session.user = { username: user.username, role: user.role };
    res.json({ ok: true, redirect: homeFor(user) });
  });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('bday.sid');
    res.json({ ok: true });
  });
});

app.get('/api/me', requireLogin, (req, res) => res.json(req.session.user));

// ----- Content (read) -----
app.get('/api/content', requireLogin, (req, res) => {
  res.json({
    settings: db.settings,
    images: db.images.map((i) => ({ ...i, url: `/media/images/${i.file}` })),
    videos: db.videos.map((v) => ({ ...v, url: `/media/videos/${v.file}` })),
    music: db.music.map((m) => ({ ...m, url: `/media/music/${m.file}` })),
  });
});

// ----- Admin: settings -----
app.put('/api/settings', requireAdmin, wrap(async (req, res) => {
  const { title, message } = req.body || {};
  if (typeof title === 'string') db.settings.title = title.slice(0, 120);
  if (typeof message === 'string') db.settings.message = message.slice(0, 2000);
  await saveDb();
  res.json(db.settings);
}));

// ----- Admin: images and videos (both have captions) -----
function captionedMediaRoutes(kind, uploader, label) {
  app.post(`/api/${kind}`, requireAdmin, handleUpload(uploader), wrap(async (req, res) => {
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ error: `No ${label}s were uploaded.` });
    await storeUploads(kind, files);
    const caption = typeof req.body.caption === 'string' ? req.body.caption.slice(0, 300) : '';
    const added = files.map((f) => ({
      id: crypto.randomUUID(),
      file: f.filename,
      name: f.originalname,
      caption,
      addedAt: new Date().toISOString(),
    }));
    db[kind].push(...added);
    await saveDb();
    res.json({ added: added.length });
  }));

  app.patch(`/api/${kind}/:id`, requireAdmin, wrap(async (req, res) => {
    const item = db[kind].find((i) => i.id === req.params.id);
    if (!item) return res.status(404).json({ error: `That ${label} was not found.` });
    if (typeof req.body.caption === 'string') item.caption = req.body.caption.slice(0, 300);
    await saveDb();
    res.json(item);
  }));

  app.delete(`/api/${kind}/:id`, requireAdmin, wrap(async (req, res) => {
    const idx = db[kind].findIndex((i) => i.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: `That ${label} was not found.` });
    const [item] = db[kind].splice(idx, 1);
    await saveDb();
    await store.removeFile(kind, item.file);
    res.json({ ok: true });
  }));
}

captionedMediaRoutes('images', uploadImages, 'image');
captionedMediaRoutes('videos', uploadVideos, 'video');

// ----- Admin: music -----
app.post('/api/music', requireAdmin, handleUpload(uploadMusic), wrap(async (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'No songs were uploaded.' });
  await storeUploads('music', files);
  const added = files.map((f) => ({
    id: crypto.randomUUID(),
    file: f.filename,
    name: f.originalname.replace(/\.[^.]+$/, ''),
    addedAt: new Date().toISOString(),
  }));
  db.music.push(...added);
  await saveDb();
  res.json({ added: added.length });
}));

app.delete('/api/music/:id', requireAdmin, wrap(async (req, res) => {
  const idx = db.music.findIndex((m) => m.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Song not found.' });
  const [song] = db.music.splice(idx, 1);
  await saveDb();
  await store.removeFile('music', song.file);
  res.json({ ok: true });
}));

// Health check for hosts like Render.
app.get('/healthz', (req, res) => res.send('ok'));

app.use((req, res) => res.redirect('/'));

// Songs placed in seed/music/ are added to the playlist once, the first time
// the site starts with them, exactly as if the admin had uploaded them. She
// can remove them from the admin page like any other song.
async function seedMusic() {
  const dir = path.join(ROOT, 'seed', 'music');
  if (!fs.existsSync(dir)) return;
  db.seededMusic = db.seededMusic || [];
  let added = 0;
  for (const original of fs.readdirSync(dir).sort()) {
    const ext = path.extname(original).toLowerCase();
    if (!Object.values(AUDIO_TYPES).includes(ext) || db.seededMusic.includes(original)) continue;
    const file = crypto.randomBytes(16).toString('hex') + ext;
    const tmp = path.join(TMP_DIR, file);
    await fsp.copyFile(path.join(dir, original), tmp);
    const type = Object.keys(AUDIO_TYPES).find((t) => AUDIO_TYPES[t] === ext);
    try {
      await store.saveFile('music', file, tmp, type);
    } finally {
      await fsp.rm(tmp, { force: true });
    }
    db.music.push({
      id: crypto.randomUUID(),
      file,
      name: original.replace(/\.[^.]+$/, ''),
      addedAt: new Date().toISOString(),
    });
    db.seededMusic.push(original);
    added += 1;
  }
  if (added) {
    await saveDb();
    console.log(`Added ${added} song(s) from seed/music to the playlist.`);
  }
}

async function start() {
  await store.init();
  db = withDefaults(await store.readDb());
  await seedMusic().catch((err) => console.warn('Could not add seed music:', err.message));
  app.listen(PORT, () => {
    console.log(`Birthday website running on http://localhost:${PORT} (storage: ${store.name})`);
  });
}

start().catch((err) => {
  console.error('Failed to start:', err.message);
  process.exit(1);
});
