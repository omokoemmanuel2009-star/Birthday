spawnHearts(22);

const $ = (id) => document.getElementById(id);
const audio = $('audio');
let songs = [];
let songIndex = 0;
let images = [];
let slideIndex = 0;
let slideTimer;

async function init() {
  const [me, content] = await Promise.all([api('/api/me'), api('/api/content')]);
  if (me.role === 'admin') $('admin-link').hidden = false;

  setTitle(content.settings.title);
  $('message').textContent = content.settings.message;
  document.title = content.settings.title + ' 💖';

  images = content.images;
  songs = shuffle(content.music);
  renderPhotos();
  renderVideos(content.videos);
  $('empty').hidden = images.length > 0 || content.videos.length > 0;
  setupMusic();
}

// The heading uses a gradient text effect that turns emojis into flat
// shapes (or hides them on iPhone), so each emoji gets its own span that
// opts out of the effect.
const EMOJI = /(\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*|\p{Regional_Indicator}{2})/u;
function setTitle(text) {
  const h1 = $('title');
  h1.textContent = '';
  for (const part of text.split(EMOJI)) {
    if (!part) continue;
    if (EMOJI.test(part)) h1.append(el('span', { class: 'emoji', text: part }));
    else h1.append(part);
  }
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- Photos ----------
function renderPhotos() {
  const grid = $('grid');
  grid.innerHTML = '';
  if (!images.length) return;
  $('memories-title').hidden = false;
  $('slideshow').hidden = false;

  const frame = $('slide-frame');
  images.forEach((img, i) => {
    frame.insertBefore(el('img', { src: img.url, alt: img.caption || 'Photo', loading: i < 2 ? 'eager' : 'lazy' }), $('slide-caption'));

    const card = el('button', { class: 'polaroid', type: 'button', onclick: () => openLightbox(i) }, [
      el('img', { src: img.url, alt: img.caption || 'Photo', loading: 'lazy' }),
      el('div', { class: 'cap', text: img.caption || '' }),
    ]);
    card.style.setProperty('--tilt', (Math.random() * 6 - 3).toFixed(1) + 'deg');
    grid.appendChild(card);
  });

  showSlide(0);
  if (images.length < 2) {
    $('prev').hidden = true;
    $('next').hidden = true;
  }
  $('prev').onclick = () => { showSlide(slideIndex - 1); restartSlides(); };
  $('next').onclick = () => { showSlide(slideIndex + 1); restartSlides(); };
  restartSlides();
}

function showSlide(i) {
  const slides = $('slide-frame').querySelectorAll('img');
  slideIndex = (i + slides.length) % slides.length;
  slides.forEach((s, k) => s.classList.toggle('active', k === slideIndex));
  $('slide-caption').textContent = images[slideIndex].caption || '';
}

function restartSlides() {
  clearInterval(slideTimer);
  if (images.length > 1) slideTimer = setInterval(() => showSlide(slideIndex + 1), 5000);
}

function openLightbox(i) {
  $('lb-img').src = images[i].url;
  $('lb-img').alt = images[i].caption || 'Photo';
  $('lb-cap').textContent = images[i].caption || '';
  $('lightbox').classList.add('open');
}
function closeLightbox() { $('lightbox').classList.remove('open'); }
$('lb-close').onclick = closeLightbox;
$('lightbox').onclick = (e) => { if (e.target.id === 'lightbox') closeLightbox(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLightbox(); });

// ---------- Videos ----------
// The background music pauses while a video plays, and picks up again after.
let musicPausedForVideo = false;

function renderVideos(videos) {
  const box = $('videos');
  box.innerHTML = '';
  if (!videos.length) return;
  $('videos-title').hidden = false;
  for (const v of videos) {
    // "#t=0.1" makes phones show the first frame instead of a black box.
    const video = el('video', { src: v.url + '#t=0.1', controls: '', preload: 'metadata', playsinline: '' });
    video.addEventListener('play', () => {
      document.querySelectorAll('#videos video').forEach((other) => { if (other !== video) other.pause(); });
      if (!audio.paused) {
        musicPausedForVideo = true;
        audio.pause();
      }
    });
    const resume = () => {
      const anyPlaying = [...document.querySelectorAll('#videos video')].some((x) => !x.paused);
      if (musicPausedForVideo && !anyPlaying) {
        musicPausedForVideo = false;
        audio.play().catch(() => {});
      }
    };
    video.addEventListener('pause', resume);
    video.addEventListener('ended', resume);
    box.append(el('div', { class: 'video-card' }, [video, el('div', { class: 'cap', text: v.caption || '' })]));
  }
}

// ---------- Music ----------
function setupMusic() {
  if (!songs.length) return;
  $('player').hidden = false;
  if (songs.length > 1) $('skip').hidden = false;
  loadSong(0);

  audio.addEventListener('ended', () => {
    loadSong(songIndex + 1);
    audio.play().catch(() => {});
  });
  audio.addEventListener('play', updatePlayer);
  audio.addEventListener('pause', updatePlayer);
  $('play').onclick = () => {
    musicPausedForVideo = false;
    if (audio.paused) {
      document.querySelectorAll('#videos video').forEach((v) => v.pause());
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  };
  $('skip').onclick = () => { loadSong(songIndex + 1); audio.play().catch(() => {}); };
}

function loadSong(i) {
  songIndex = (i + songs.length) % songs.length;
  audio.src = songs[songIndex].url;
  // A single song loops forever; with several, the playlist cycles.
  audio.loop = songs.length === 1;
  $('track').textContent = '♪ ' + songs[songIndex].name;
}

function updatePlayer() {
  const playing = !audio.paused;
  $('player').classList.toggle('playing', playing);
  $('play').textContent = playing ? '❚❚' : '▶';
  $('play').setAttribute('aria-label', playing ? 'Pause music' : 'Play music');
}

// ---------- Intro ----------
$('open-gift').onclick = () => {
  $('intro').classList.add('hidden');
  confetti();
  if (songs.length) audio.play().catch(() => {});
};

function confetti() {
  const box = el('div', { class: 'confetti' });
  const colors = ['#ff6f91', '#ffd08a', '#ffb3c6', '#ffffff', '#c77dff', '#7ae7c7'];
  for (let i = 0; i < 140; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = colors[i % colors.length];
    p.style.animationDuration = 2.5 + Math.random() * 2.5 + 's';
    p.style.animationDelay = Math.random() * 0.8 + 's';
    p.style.transform = `rotate(${Math.random() * 360}deg)`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 6000);
}

init().catch((err) => toast(err.message, true));
