(() => {
  'use strict';

  /* ======================= CONFIG ======================= */
  // Worker adresinizi buraya yazın. Boş ise aynı origin kullanılır.
  const API_BASE = 'https://zetload-api.zetload-api.workers.dev';
  const TOKEN_KEY = 'zl_admin_token';

  /* ======================= HELPERS ======================= */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const fmt = (n) => (n == null || isNaN(Number(n))) ? '—' : Number(n).toLocaleString('tr-TR');
  const fmtDate = (s) => {
    if (!s) return '—';
    const d = new Date(s);
    return isNaN(d) ? '—' : d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric' });
  };
  const icon = (id, cls = 'icon') => `<svg class="${cls}"><use href="#i-${id}"/></svg>`;

  const getToken = () => localStorage.getItem(TOKEN_KEY);
  const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);
  const clearToken = () => localStorage.removeItem(TOKEN_KEY);

  function toast(msg, type = 'ok') {
    const t = $('#toast');
    t.classList.toggle('err', type === 'err');
    t.querySelector('use').setAttribute('href', type === 'err' ? '#i-alert' : '#i-check');
    t.querySelector('span').textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), 3200);
  }

  function setMsg(el, text, type = '') {
    el.textContent = text;
    el.className = 'form-msg' + (type ? ' ' + type : '');
  }

  function table(container, cols, rows, emptyTitle, emptyText) {
    if (!rows || !rows.length) {
      container.innerHTML = `<div class="empty">${icon('inbox')}<strong>${esc(emptyTitle)}</strong><span>${esc(emptyText)}</span></div>`;
      return;
    }
    const head = cols.map(c => `<th class="${c.num ? 'num' : ''}">${esc(c.label)}</th>`).join('');
    const body = rows.map(r => `<tr>${cols.map(c => {
      const content = c.render ? c.render(r) : esc(r[c.key]);
      return `<td class="${c.num ? 'num' : ''}">${content}</td>`;
    }).join('')}</tr>`).join('');
    container.innerHTML = `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  /* ======================= API ======================= */
  async function api(path, { method = 'GET', body, form } = {}) {
    const headers = {};
    const token = getToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;

    let payload;
    if (form) {
      payload = form; // tarayıcı multipart Content-Type'ı kendisi ekler
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    const res = await fetch(API_BASE + path, { method, headers, body: payload });

    if (res.status === 401) {
      clearToken();
      showLogin('Oturumunuz sona erdi. Lütfen tekrar giriş yapın.');
      throw new Error('unauthorized');
    }
    if (!res.ok) {
      let msg = res.statusText || 'İstek başarısız';
      try { const j = await res.json(); msg = j.error || j.message || msg; } catch (_) {}
      throw new Error(msg);
    }
    const ct = res.headers.get('content-type') || '';
    return ct.includes('application/json') ? res.json() : res.text();
  }

  /* ======================= VIEWS ======================= */
  function showLogin(msg) {
    $('#app-view').hidden = true;
    $('#login-view').hidden = false;
    const err = $('#login-error');
    if (msg) {
      err.querySelector('span').textContent = msg;
      err.hidden = false;
    } else {
      err.hidden = true;
    }
    $('#login-pass').value = '';
  }

  function showApp() {
    $('#login-view').hidden = true;
    $('#app-view').hidden = false;
  }

  /* ======================= NAVIGATION ======================= */
  const TAB_META = {
    genel: ['Genel', 'Site trafiği ve indirme özetleri.'],
    indirmeler: ['İndirmeler', 'Sürüm dosyalarının indirme istatistikleri.'],
    surumler: ['Sürümler', 'Sürüm oluşturun, dosya ekleyin ve yayın durumunu yönetin.'],
    duyurular: ['Duyurular', 'Kullanıcılara gösterilen duyuruları yönetin.'],
    ayarlar: ['Ayarlar', 'Bakım modu ve üst bant ayarları.'],
  };

  function activateTab(tab) {
    if (!TAB_META[tab]) tab = 'genel';
    $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.panel').forEach(p => p.classList.toggle('active', p.dataset.panel === tab));
    $('#page-title').textContent = TAB_META[tab][0];
    $('#page-desc').textContent = TAB_META[tab][1];
    closeMobileNav();
    // Grafik boyutlarını yeni görünür panele göre yenile
    [dailyChart, dlChart].forEach(c => c && c.resize());
  }

  function openMobileNav() { $('#app-view').classList.add('nav-open'); }
  function closeMobileNav() { $('#app-view').classList.remove('nav-open'); }

  $$('.nav-item').forEach(btn => btn.addEventListener('click', () => activateTab(btn.dataset.tab)));
  $('#menu-btn').addEventListener('click', openMobileNav);
  $('#overlay').addEventListener('click', closeMobileNav);
  $('#sb-toggle').addEventListener('click', () => {
    const app = $('#app-view');
    app.classList.toggle('sb-collapsed');
    $('#sb-toggle').title = app.classList.contains('sb-collapsed') ? 'Menüyü genişlet' : 'Menüyü daralt';
  });

  /* ======================= CHARTS ======================= */
  let dailyChart = null;
  let dlChart = null;

  if (window.Chart) {
    Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
    Chart.defaults.color = '#71809a';
  }

  function baseOptions() {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0e1526',
          borderColor: '#2a3a5c',
          borderWidth: 1,
          titleColor: '#e6edf7',
          bodyColor: '#a3b1c6',
          padding: 10,
          cornerRadius: 8,
          displayColors: false,
        },
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { maxTicksLimit: 8 } },
        y: { beginAtZero: true, border: { display: false }, grid: { color: 'rgba(148,163,184,0.08)' } },
      },
    };
  }

  function renderDaily(daily) {
    const labels = daily.map(d => d.date);
    const values = daily.map(d => d.views);
    if (!window.Chart) return;
    if (!dailyChart) {
      dailyChart = new Chart($('#chart-daily'), {
        type: 'line',
        data: {
          labels,
          datasets: [{
            label: 'Görüntüleme',
            data: values,
            tension: 0.4,
            fill: true,
            borderColor: '#22d3ee',
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 5,
            pointHoverBackgroundColor: '#22d3ee',
            backgroundColor: (ctx) => {
              const { chart } = ctx;
              const { ctx: c, chartArea } = chart;
              if (!chartArea) return 'transparent';
              const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
              g.addColorStop(0, 'rgba(34,211,238,0.22)');
              g.addColorStop(1, 'rgba(34,211,238,0)');
              return g;
            },
          }],
        },
        options: baseOptions(),
      });
    } else {
      dailyChart.data.labels = labels;
      dailyChart.data.datasets[0].data = values;
      dailyChart.update();
    }
  }

  function renderDl(byRelease) {
    const labels = byRelease.map(r => r.tag);
    const values = byRelease.map(r => r.count);
    if (!window.Chart) return;
    if (!dlChart) {
      const opts = baseOptions();
      opts.interaction = { mode: 'nearest', intersect: true };
      dlChart = new Chart($('#chart-dl'), {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: 'İndirme',
            data: values,
            backgroundColor: 'rgba(59,130,246,0.75)',
            hoverBackgroundColor: '#3b82f6',
            borderRadius: 6,
            borderSkipped: false,
            maxBarThickness: 48,
          }],
        },
        options: opts,
      });
    } else {
      dlChart.data.labels = labels;
      dlChart.data.datasets[0].data = values;
      dlChart.update();
    }
  }

  /* ======================= LOADERS ======================= */
  // Beklenen yanıt: { total, today, last30, daily:[{date,views}], paths:[{path,views}], referrers:[{source,views}], countries:[{country,views}] }
  async function loadStats() {
    const s = await api('/api/stats');
    $('#st-total').textContent = fmt(s.total);
    $('#st-today').textContent = fmt(s.today);
    $('#st-30').textContent = fmt(s.last30);
    $('#st-30-foot').textContent = s.last30 != null ? `Günlük ortalama ${fmt(Math.round(s.last30 / 30))}` : '—';
    $('#st-downloads').textContent = fmt(s.downloads);

    renderDaily(s.daily || []);

    table($('#tbl-paths'),
      [{ label: 'Sayfa', render: r => `<span class="path">${esc(r.path)}</span>` }, { label: 'Görüntüleme', key: 'views', num: true, render: r => fmt(r.views) }],
      s.paths, 'Veri yok', 'Henüz sayfa görüntüleme kaydı bulunmuyor.');

    table($('#tbl-refs'),
      [{ label: 'Kaynak', key: 'source' }, { label: 'Ziyaret', key: 'views', num: true, render: r => fmt(r.views) }],
      s.referrers, 'Veri yok', 'Henüz kaynak verisi bulunmuyor.');

    table($('#tbl-countries'),
      [{ label: 'Ülke', key: 'country' }, { label: 'Ziyaret', key: 'views', num: true, render: r => fmt(r.views) }],
      s.countries, 'Veri yok', 'Henüz ülke verisi bulunmuyor.');
  }

  // Beklenen yanıt: { total, top, releases, byRelease:[{tag,count}], assets:[{name,release,downloads}] }
  async function loadDownloads() {
    const d = await api('/api/downloads');
    $('#dl-total').textContent = fmt(d.total);
    $('#dl-top').textContent = d.top || '—';
    $('#dl-count').textContent = fmt(d.releases);

    renderDl(d.byRelease || []);

    table($('#tbl-dl-assets'),
      [
        { label: 'Dosya', render: r => `<span class="path">${esc(r.name)}</span>` },
        { label: 'Sürüm', render: r => `<span class="release-tag">${esc(r.release)}</span>` },
        { label: 'İndirme', key: 'downloads', num: true, render: r => fmt(r.downloads) },
      ],
      d.assets, 'Dosya yok', 'Yüklenmiş bir sürüm dosyası bulunmuyor.');
  }

  // Beklenen yanıt: [{ id, tag, name, body, draft, prerelease, published_at, html_url, assets:[] }]
  let releasesCache = [];
  let editingReleaseId = null;

  async function loadReleases() {
    releasesCache = await api('/api/releases') || [];
    renderReleases();
    fillAssetSelect();
  }

  function statusBadge(r) {
    if (r.draft) return '<span class="badge warn">Taslak</span>';
    if (r.prerelease) return '<span class="badge neutral">Ön sürüm</span>';
    return '<span class="badge ok">Yayında</span>';
  }

  function actionBtn(act, id, iconId, label, extra = '') {
    return `<button class="btn ghost sm ${extra}" type="button" data-act="${act}" data-id="${esc(id)}">${icon(iconId, 'icon icon-sm')}<span>${label}</span></button>`;
  }

  function renderReleases() {
    table($('#tbl-releases'),
      [
        { label: 'Sürüm', render: r => `<div class="release-title">${esc(r.name || r.tag)}</div><span class="release-tag">${esc(r.tag)}</span>` },
        { label: 'Durum', render: r => statusBadge(r) },
        { label: 'Tarih', render: r => `<span class="muted">${fmtDate(r.published_at)}</span>` },
        {
          label: 'İşlemler',
          render: r => `<div class="row-actions">
            ${r.draft
              ? actionBtn('publish', r.id, 'check', 'Yayınla')
              : actionBtn('draft', r.id, 'file', 'Taslağa al')}
            ${actionBtn('edit', r.id, 'edit', 'Notlar')}
            ${r.html_url ? `<a class="btn ghost sm" href="${esc(r.html_url)}" target="_blank" rel="noopener">${icon('ext', 'icon icon-sm')}<span>GitHub</span></a>` : ''}
            ${actionBtn('delete', r.id, 'trash', 'Sil', 'danger')}
          </div>`,
        },
      ],
      releasesCache, 'Henüz sürüm yok', 'Yukarıdaki formdan ilk sürümü oluşturabilirsiniz.');
  }

  function fillAssetSelect() {
    const sel = $('#asset-release');
    const current = sel.value;
    sel.innerHTML = '<option value="">Sürüm seçin…</option>' +
      releasesCache.map(r => `<option value="${esc(r.id)}">${esc(r.tag)}${r.draft ? ' (taslak)' : ''}</option>`).join('');
    if (current) sel.value = current;
  }

  // Beklenen yanıt: [{ id, text, created_at }]
  async function loadAnnouncements() {
    const list = await api('/api/announcements') || [];
    const box = $('#ann-list');
    if (!list.length) {
      box.innerHTML = `<div class="empty">${icon('megaphone')}<strong>Henüz duyuru yok</strong><span>İlk duyurunuzu yukarıdan ekleyebilirsiniz.</span></div>`;
      return;
    }
    box.innerHTML = list.map(a => `
      <div class="ann-item">
        <div class="ann-body">
          <p>${esc(a.text)}</p>
          <time>${fmtDate(a.created_at)}</time>
        </div>
        <button class="icon-btn danger" type="button" data-del="${esc(a.id)}" title="Duyuruyu sil" aria-label="Duyuruyu sil">${icon('trash')}</button>
      </div>`).join('');
  }

  // Beklenen yanıt: { maintenance: boolean, banner: string }
  async function loadSettings() {
    const s = await api('/api/settings');
    $('#set-maint').checked = !!s.maintenance;
    $('#set-banner').value = s.banner || '';
  }

  async function loadAll() {
    const btns = [$('#refresh-btn'), $('#refresh-mobile')];
    btns.forEach(b => { b.disabled = true; });
    $('#refresh-btn').classList.add('spinning');
    try {
      const results = await Promise.allSettled([
        loadStats(), loadDownloads(), loadReleases(), loadAnnouncements(), loadSettings(),
      ]);
      const failed = results.filter(r => r.status === 'rejected' && r.reason?.message !== 'unauthorized');
      if (failed.length) {
        toast(`${failed.length} veri kaynağı yüklenemedi.`, 'err');
      }
      if (results.every(r => r.status === 'fulfilled')) {
        $('#last-updated').textContent = 'Son güncelleme: ' +
          new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      }
    } finally {
      btns.forEach(b => { b.disabled = false; });
      $('#refresh-btn').classList.remove('spinning');
    }
  }

  $('#refresh-btn').addEventListener('click', loadAll);
  $('#refresh-mobile').addEventListener('click', loadAll);

  /* ======================= LOGIN / LOGOUT ======================= */
  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#login-btn');
    const err = $('#login-error');
    err.hidden = true;
    btn.disabled = true;
    try {
      const res = await fetch(API_BASE + '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: $('#login-user').value.trim(), password: $('#login-pass').value }),
      });
      if (!res.ok) {
        let message = res.status === 401
          ? 'Kullanıcı adı veya şifre hatalı.'
          : `Giriş başarısız (HTTP ${res.status}). Worker API adresini ve /api/auth/login rotasını kontrol edin.`;
        try {
          const errorData = await res.json();
          message = errorData.error || errorData.message || message;
        } catch (_) {}
        throw new Error(message);
      }
      const data = await res.json();
      if (!data || !data.token) {
        throw new Error('Sunucu giriş yanıtında token göndermedi. Worker yanıtını kontrol edin.');
      }
      setToken(data.token);
      $('#login-pass').value = '';
      showApp();
      activateTab('genel');
      loadAll();
    } catch (ex) {
      err.querySelector('span').textContent = ex.message;
      err.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });

  $('#logout-btn').addEventListener('click', () => {
    clearToken();
    closeMobileNav();
    showLogin();
  });

  /* ======================= RELEASE ACTIONS ======================= */
  $('#rel-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#rel-msg');
    const tag = $('#rel-tag').value.trim();
    if (!tag) return setMsg(msg, 'Sürüm etiketi zorunlu.', 'err');
    const btn = e.submitter || e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    setMsg(msg, 'Oluşturuluyor…');
    try {
      await api('/api/releases', {
        method: 'POST',
        body: {
          tag,
          name: $('#rel-name').value.trim(),
          body: $('#rel-body').value,
          draft: $('#rel-draft').checked,
          prerelease: $('#rel-pre').checked,
        },
      });
      e.target.reset();
      setMsg(msg, 'Sürüm oluşturuldu.', 'ok');
      toast('Sürüm oluşturuldu.');
      await loadReleases();
    } catch (ex) {
      if (ex.message !== 'unauthorized') setMsg(msg, ex.message, 'err');
    } finally {
      btn.disabled = false;
    }
  });

  $('#asset-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#asset-msg');
    const releaseId = $('#asset-release').value;
    const file = $('#asset-file').files[0];
    if (!releaseId) return setMsg(msg, 'Lütfen bir sürüm seçin.', 'err');
    if (!file) return setMsg(msg, 'Lütfen bir dosya seçin.', 'err');
    const fd = new FormData();
    fd.append('file', file);
    const btn = e.submitter || e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    setMsg(msg, 'Yükleniyor…');
    try {
      await api(`/api/releases/${encodeURIComponent(releaseId)}/assets`, { method: 'POST', form: fd });
      e.target.reset();
      setMsg(msg, 'Dosya yüklendi.', 'ok');
      toast('Dosya yüklendi.');
      await loadAll();
    } catch (ex) {
      if (ex.message !== 'unauthorized') setMsg(msg, ex.message, 'err');
    } finally {
      btn.disabled = false;
    }
  });

  $('#tbl-releases').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const id = b.dataset.id;
    const act = b.dataset.act;

    try {
      if (act === 'publish' || act === 'draft') {
        await api(`/api/releases/${encodeURIComponent(id)}`, { method: 'PATCH', body: { draft: act === 'draft' } });
        toast(act === 'publish' ? 'Sürüm yayınlandı.' : 'Sürüm taslağa alındı.');
        await loadReleases();
      } else if (act === 'edit') {
        const r = releasesCache.find(x => String(x.id) === String(id));
        if (!r) return;
        editingReleaseId = id;
        $('#edit-body').value = r.body || '';
        $('#edit-dialog').showModal();
      } else if (act === 'delete') {
        if (!confirm('Bu sürüm ve bağlı dosyalar kalıcı olarak silinecek. Devam etmek istiyor musunuz?')) return;
        await api(`/api/releases/${encodeURIComponent(id)}`, { method: 'DELETE' });
        toast('Sürüm silindi.');
        await loadAll();
      }
    } catch (ex) {
      if (ex.message !== 'unauthorized') toast(ex.message, 'err');
    }
  });

  $('#edit-save').addEventListener('click', async () => {
    if (!editingReleaseId) return;
    try {
      await api(`/api/releases/${encodeURIComponent(editingReleaseId)}`, {
        method: 'PATCH',
        body: { body: $('#edit-body').value },
      });
      $('#edit-dialog').close();
      toast('Sürüm notları güncellendi.');
      await loadReleases();
    } catch (ex) {
      if (ex.message !== 'unauthorized') toast(ex.message, 'err');
    }
  });

  $$('[data-close]').forEach(b => b.addEventListener('click', () => $('#edit-dialog').close()));

  /* ======================= ANNOUNCEMENTS ======================= */
  const ANN_LIMIT = 500;
  const annText = $('#ann-text');
  const annCount = $('#ann-count');
  const annSubmit = $('#ann-submit');

  function updateAnnCounter() {
    const len = annText.value.length;
    annCount.textContent = `${len} / ${ANN_LIMIT}`;
    annCount.classList.toggle('near', len > ANN_LIMIT * 0.85 && len <= ANN_LIMIT);
    annCount.classList.toggle('over', len >= ANN_LIMIT);
    annSubmit.disabled = !annText.value.trim();
  }
  annText.addEventListener('input', updateAnnCounter);
  updateAnnCounter();

  $('#ann-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#ann-msg');
    const text = annText.value.trim();
    if (!text) return;
    annSubmit.disabled = true;
    setMsg(msg, 'Ekleniyor…');
    try {
      await api('/api/announcements', { method: 'POST', body: { text } });
      annText.value = '';
      updateAnnCounter();
      setMsg(msg, 'Duyuru eklendi.', 'ok');
      toast('Duyuru eklendi.');
      await loadAnnouncements();
    } catch (ex) {
      if (ex.message !== 'unauthorized') setMsg(msg, ex.message, 'err');
    } finally {
      updateAnnCounter();
    }
  });

  $('#ann-list').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]');
    if (!b) return;
    if (!confirm('Bu duyuru silinsin mi?')) return;
    try {
      await api(`/api/announcements/${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' });
      toast('Duyuru silindi.');
      await loadAnnouncements();
    } catch (ex) {
      if (ex.message !== 'unauthorized') toast(ex.message, 'err');
    }
  });

  /* ======================= SETTINGS ======================= */
  $('#set-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#set-msg');
    const btn = e.submitter || e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    setMsg(msg, 'Kaydediliyor…');
    try {
      await api('/api/settings', {
        method: 'PUT',
        body: { maintenance: $('#set-maint').checked, banner: $('#set-banner').value.trim() },
      });
      setMsg(msg, 'Ayarlar kaydedildi.', 'ok');
      toast('Ayarlar kaydedildi.');
    } catch (ex) {
      if (ex.message !== 'unauthorized') setMsg(msg, ex.message, 'err');
    } finally {
      btn.disabled = false;
    }
  });

  /* ======================= INIT ======================= */
  if (getToken()) {
    showApp();
    activateTab('genel');
    loadAll();
  } else {
    showLogin();
  }
})();
