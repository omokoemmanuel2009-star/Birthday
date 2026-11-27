const express = require('express');
const session = require('express-session');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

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
// Where uploaded files and the database live. Point STORAGE_DIR at a
// persistent disk/volume when hosting, so uploads survive redeploys.
const STORAGE_DIR = process.env.STORAGE_DIR ? path.resolve(process.env.STORAGE_DIR) : ROOT;
const DATA_DIR = path.join(STORAGE_DIR, 'data');
const UPLOAD_DIR = path.join(STORAGE_DIR, 'uploads');
const IMAGE_DIR = path.join(UPLOAD_DIR, 'images');
const MUSIC_DIR = path.join(UPLOAD_DIR, 'music');
const DB_FILE = path.join(DATA_DIR, 'db.json');

for (const dir of [DATA_DIR, IMAGE_DIR, MUSIC_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

// ---------------------------------------------------------------------------
// Tiny JSON "database"
// ---------------------------------------------------------------------------
const DEFAULT_DB = {
  settings: {
    title: 'Happy Birthday, My Love',
    message: 'Every picture here is a memory I treasure with you. ❤️',
  },
  images: [],
  music: [],
};

function loadDb() {
  try {
    const db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    return { ...DEFAULT_DB, ...db, settings: { ...DEFAULT_DB.settings, ...db.settings } };
  } catch {
    return JSON.parse(JSON.stringify(DEFAULT_DB));
  }
}

function saveDb(db) {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

let db = loadDb();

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

function makeUploader(dir, types, maxMb) {
  return multer({
    storage: multer.diskStorage({
      destination: dir,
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

const uploadImages = makeUploader(IMAGE_DIR, IMAGE_TYPES, 25).array('images', 50);
const uploadMusic = makeUploader(MUSIC_DIR, AUDIO_TYPES, 50).array('music', 20);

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
app.use('/media/images', requireLogin, express.static(IMAGE_DIR, { fallthrough: false }));
app.use('/media/music', requireLogin, express.static(MUSIC_DIR, { fallthrough: false }));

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
    music: db.music.map((m) => ({ ...m, url: `/media/music/${m.file}` })),
  });
});

// ----- Admin: settings -----
app.put('/api/settings', requireAdmin, (req, res) => {
  const { title, message } = req.body || {};
  if (typeof title === 'string') db.settings.title = title.slice(0, 120);
  if (typeof message === 'string') db.settings.message = message.slice(0, 2000);
  saveDb(db);
  res.json(db.settings);
});

// ----- Admin: images -----
app.post('/api/images', requireAdmin, handleUpload(uploadImages), (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'No images were uploaded.' });
  const caption = typeof req.body.caption === 'string' ? req.body.caption.slice(0, 300) : '';
  const added = files.map((f) => ({
    id: crypto.randomUUID(),
    file: f.filename,
    name: f.originalname,
    caption,
    addedAt: new Date().toISOString(),
  }));
  db.images.push(...added);
  saveDb(db);
  res.json({ added: added.length });
});

app.patch('/api/images/:id', requireAdmin, (req, res) => {
  const img = db.images.find((i) => i.id === req.params.id);
  if (!img) return res.status(404).json({ error: 'Image not found.' });
  if (typeof req.body.caption === 'string') img.caption = req.body.caption.slice(0, 300);
  saveDb(db);
  res.json(img);
});

app.delete('/api/images/:id', requireAdmin, (req, res) => {
  const idx = db.images.findIndex((i) => i.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Image not found.' });
  const [img] = db.images.splice(idx, 1);
  fs.rm(path.join(IMAGE_DIR, path.basename(img.file)), { force: true }, () => {});
  saveDb(db);
  res.json({ ok: true });
});

// ----- Admin: music -----
app.post('/api/music', requireAdmin, handleUpload(uploadMusic), (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'No songs were uploaded.' });
  const added = files.map((f) => ({
    id: crypto.randomUUID(),
    file: f.filename,
    name: f.originalname.replace(/\.[^.]+$/, ''),
    addedAt: new Date().toISOString(),
  }));
  db.music.push(...added);
  saveDb(db);
  res.json({ added: added.length });
});

app.delete('/api/music/:id', requireAdmin, (req, res) => {
  const idx = db.music.findIndex((m) => m.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Song not found.' });
  const [song] = db.music.splice(idx, 1);
  fs.rm(path.join(MUSIC_DIR, path.basename(song.file)), { force: true }, () => {});
  saveDb(db);
  res.json({ ok: true });
});

app.use((req, res) => res.redirect('/'));

app.listen(PORT, () => {
  console.log(`Birthday website running on http://localhost:${PORT}`);
});
