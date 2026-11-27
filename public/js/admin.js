const $ = (id) => document.getElementById(id);

async function refresh() {
  const content = await api('/api/content');
  $('title').value = content.settings.title;
  $('message').value = content.settings.message;
  renderImages(content.images);
  renderMusic(content.music);
}

// ---------- Settings ----------
$('settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: $('title').value, message: $('message').value }),
    });
    toast('Message saved 💖');
  } catch (err) {
    toast(err.message, true);
  }
});

// ---------- Images ----------
function renderImages(images) {
  $('image-count').textContent = images.length;
  const list = $('image-list');
  list.innerHTML = '';
  if (!images.length) {
    list.append(el('p', { class: 'hint', text: 'No pictures yet.' }));
    return;
  }
  for (const img of images) {
    const caption = el('input', { type: 'text', value: img.caption || '', placeholder: 'Caption', maxlength: '300', 'aria-label': 'Caption' });
    const save = el('button', {
      class: 'btn small ghost', type: 'button', text: 'Save caption',
      onclick: async () => {
        try {
          await api(`/api/images/${img.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ caption: caption.value }),
          });
          toast('Caption saved');
        } catch (err) { toast(err.message, true); }
      },
    });
    const del = el('button', {
      class: 'btn small danger', type: 'button', text: 'Remove',
      onclick: async () => {
        if (!confirm('Remove this picture?')) return;
        try {
          await api(`/api/images/${img.id}`, { method: 'DELETE' });
          toast('Picture removed');
          refresh();
        } catch (err) { toast(err.message, true); }
      },
    });
    list.append(
      el('div', { class: 'admin-item' }, [
        el('img', { src: img.url, alt: img.caption || img.name, loading: 'lazy' }),
        el('div', { class: 'body' }, [caption, el('div', { class: 'row' }, [save, del])]),
      ])
    );
  }
}

// ---------- Music ----------
function renderMusic(music) {
  $('music-count').textContent = music.length;
  const list = $('music-list');
  list.innerHTML = '';
  if (!music.length) {
    list.append(el('li', { text: 'No music yet.' }));
    return;
  }
  for (const song of music) {
    list.append(
      el('li', {}, [
        el('span', { class: 'name', text: '♪ ' + song.name }),
        el('audio', { src: song.url, controls: '', preload: 'none' }),
        el('button', {
          class: 'btn small danger', type: 'button', text: 'Remove',
          onclick: async () => {
            if (!confirm(`Remove "${song.name}"?`)) return;
            try {
              await api(`/api/music/${song.id}`, { method: 'DELETE' });
              toast('Song removed');
              refresh();
            } catch (err) { toast(err.message, true); }
          },
        }),
      ])
    );
  }
}

// ---------- Uploads ----------
function setupUpload({ form, input, drop, label, submit, field, url, defaultLabel, extra }) {
  const updateLabel = () => {
    const n = input.files.length;
    label.textContent = n ? `${n} file${n > 1 ? 's' : ''} selected` : defaultLabel;
  };
  input.addEventListener('change', updateLabel);

  ['dragenter', 'dragover'].forEach((ev) =>
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('drag'); })
  );
  ['dragleave', 'drop'].forEach((ev) =>
    drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('drag'); })
  );
  drop.addEventListener('drop', (e) => {
    input.files = e.dataTransfer.files;
    updateLabel();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!input.files.length) return toast('Choose at least one file first.', true);
    const data = new FormData();
    for (const f of input.files) data.append(field, f);
    if (extra) extra(data);
    submit.disabled = true;
    const original = submit.textContent;
    submit.textContent = 'Uploading…';
    try {
      const res = await api(url, { method: 'POST', body: data });
      toast(`Added ${res.added} file${res.added > 1 ? 's' : ''} 🎉`);
      form.reset();
      updateLabel();
      refresh();
    } catch (err) {
      toast(err.message, true);
    } finally {
      submit.disabled = false;
      submit.textContent = original;
    }
  });
}

setupUpload({
  form: $('image-form'), input: $('image-input'), drop: $('image-drop'), label: $('image-label'),
  submit: $('image-submit'), field: 'images', url: '/api/images',
  defaultLabel: 'Click or drop pictures here',
  extra: (data) => data.append('caption', $('caption').value),
});

setupUpload({
  form: $('music-form'), input: $('music-input'), drop: $('music-drop'), label: $('music-label'),
  submit: $('music-submit'), field: 'music', url: '/api/music',
  defaultLabel: 'Click or drop songs here',
});

refresh().catch((err) => toast(err.message, true));
