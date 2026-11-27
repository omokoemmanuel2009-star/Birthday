// Where photos, songs and the site's data (message, captions, lists) are kept.
//
// - SupabaseStore: used when SUPABASE_URL is set. Everything lives in a private
//   Supabase Storage bucket, so free hosts with throwaway disks (e.g. Render's
//   free plan) don't lose uploads when they restart.
// - LocalStore: used otherwise. Files are kept on this computer's disk.

const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const DB_NAME = 'db.json';

class LocalStore {
  constructor(root) {
    this.dataFile = path.join(root, 'data', DB_NAME);
    this.uploadDir = path.join(root, 'uploads');
    this.name = `local disk (${root})`;
  }

  async init() {
    for (const dir of [path.dirname(this.dataFile), path.join(this.uploadDir, 'images'), path.join(this.uploadDir, 'videos'), path.join(this.uploadDir, 'music')]) {
      await fsp.mkdir(dir, { recursive: true });
    }
  }

  async readDb() {
    try {
      return JSON.parse(await fsp.readFile(this.dataFile, 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return null;
      throw err;
    }
  }

  async writeDb(db) {
    const tmp = this.dataFile + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(db, null, 2));
    await fsp.rename(tmp, this.dataFile);
  }

  async saveFile(kind, name, tmpPath) {
    const dest = path.join(this.uploadDir, kind, name);
    try {
      await fsp.rename(tmpPath, dest);
    } catch {
      await fsp.copyFile(tmpPath, dest); // tmp dir may be on another drive
    }
  }

  async removeFile(kind, name) {
    await fsp.rm(path.join(this.uploadDir, kind, name), { force: true });
  }

  async send(kind, name, res) {
    const file = path.join(this.uploadDir, kind, name);
    if (!fs.existsSync(file)) return res.sendStatus(404);
    res.sendFile(file, { maxAge: '1d' });
  }
}

class SupabaseStore {
  constructor({ url, key, bucket }) {
    const { createClient } = require('@supabase/supabase-js');
    this.client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    this.bucket = bucket;
    this.name = `Supabase bucket "${bucket}"`;
    this.signed = new Map(); // object path -> { url, expires }
  }

  get files() {
    return this.client.storage.from(this.bucket);
  }

  async init() {
    const { data, error } = await this.client.storage.getBucket(this.bucket);
    if (data && !error) return;
    const created = await this.client.storage.createBucket(this.bucket, { public: false });
    if (created.error) {
      throw new Error(
        `Could not open or create the Supabase storage bucket "${this.bucket}": ${created.error.message}. ` +
          'Check SUPABASE_URL and SUPABASE_SECRET_KEY.'
      );
    }
  }

  async readDb() {
    // Check the file exists first, so a network hiccup is never mistaken for
    // "no data yet" (which would make the site start empty).
    const listed = await this.files.list('', { search: DB_NAME });
    if (listed.error) throw new Error(`Could not read site data from Supabase: ${listed.error.message}`);
    if (!listed.data.some((f) => f.name === DB_NAME)) return null;

    const { data, error } = await this.files.download(DB_NAME);
    if (error) throw new Error(`Could not read site data from Supabase: ${error.message}`);
    return JSON.parse(await data.text());
  }

  async writeDb(db) {
    const { error } = await this.files.upload(DB_NAME, Buffer.from(JSON.stringify(db, null, 2)), {
      contentType: 'application/json',
      cacheControl: '0',
      upsert: true,
    });
    if (error) throw new Error(`Could not save site data to Supabase: ${error.message}`);
  }

  async saveFile(kind, name, tmpPath, contentType) {
    const body = await fsp.readFile(tmpPath);
    const { error } = await this.files.upload(`${kind}/${name}`, body, {
      contentType,
      cacheControl: '86400',
      upsert: false,
    });
    if (error) throw new Error(`Upload to Supabase failed: ${error.message}`);
  }

  async removeFile(kind, name) {
    const key = `${kind}/${name}`;
    this.signed.delete(key);
    const { error } = await this.files.remove([key]);
    if (error) console.warn(`Could not delete ${key} from Supabase: ${error.message}`);
  }

  // Send the browser to a short-lived private link for the file.
  async send(kind, name, res) {
    const key = `${kind}/${name}`;
    const now = Date.now();
    let entry = this.signed.get(key);
    if (!entry || entry.expires - now < 30 * 60 * 1000) {
      const ttl = 2 * 60 * 60; // 2 hours
      const { data, error } = await this.files.createSignedUrl(key, ttl);
      if (error || !data) return res.sendStatus(404);
      entry = { url: data.signedUrl, expires: now + ttl * 1000 };
      this.signed.set(key, entry);
    }
    res.set('Cache-Control', 'private, max-age=600');
    res.redirect(302, entry.url);
  }
}

function createStore(root) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url || key) {
    if (!url || !key) throw new Error('Set both SUPABASE_URL and SUPABASE_SECRET_KEY to use Supabase.');
    return new SupabaseStore({ url, key, bucket: process.env.SUPABASE_BUCKET || 'birthday-site' });
  }
  return new LocalStore(root);
}

module.exports = { createStore };
