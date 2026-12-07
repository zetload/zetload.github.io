(() => {
  'use strict';
  const API_BASE = 'https://zetload-api.zetload-api.workers.dev';
  const TOKEN_KEY = 'zl_admin_token';
  const $ = (s) => document.querySelector(s);
  const fmt = (v) => Number(v || 0).toLocaleString('tr-TR');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let chart = null;

  function getToken() { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY); }
  function setToken(token, remember) {
    localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY);
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  }
  function clearToken() { localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY); }
  function toast(message, bad=false) {
    const el = $('#toast'); el.textContent = message; el.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.className = 'toast', 2800);
  }
  async function request(path, options={}) {
    const headers = {...(options.headers || {})};
    if (getToken()) headers.Authorization = 'Bearer ' + getToken();
    if (options.body && !(options.body instanceof Blob)) headers['Content-Type'] = 'application/json';
    const res = await fetch(API_BASE + path, {...options, headers,
      body: options.body && !(options.body instanceof Blob) ? JSON.stringify(options.body) : options.body});
    if (res.status === 401) { clearToken(); showLogin('Oturum süresi doldu. Yeniden giriş yapın.'); throw new Error('Oturum gerekli'); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `İstek başarısız (${res.status})`);
    return data;
  }
  function showLogin(message='') {
    $('#dashboard').hidden = true; $('#loginView').hidden = false;
    $('#loginError').textContent = message; $('#loginError').hidden = !message;
  }
  function showDashboard() { $('#loginView').hidden = true; $('#dashboard').hidden = false; }

  $('#loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('#loginButton'); button.disabled = true; button.textContent = 'Kontrol ediliyor…';
    $('#loginError').hidden = true;
    try {
      const res = await fetch(API_BASE + '/api/auth/login', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({username:$('#username').value.trim(), password:$('#password').value, remember:$('#remember').checked})
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Giriş başarısız.');
      setToken(data.token, $('#remember').checked);
      $('#password').value = '';
      showDashboard(); await loadAll();
    } catch (e) { $('#loginError').textContent = e.message; $('#loginError').hidden = false; }
    finally { button.disabled = false; button.textContent = 'Giriş yap'; }
  });

  $('#logoutButton').addEventListener('click', async () => {
    try { await request('/api/auth/logout', {method:'POST'}); } catch (_) {}
    clearToken(); showLogin();
  });
  $('#refreshButton').addEventListener('click', () => loadAll().catch(e => toast(e.message, true)));

  function duration(seconds) {
    const s = Math.max(0, Number(seconds)||0);
    if (s < 60) return `${Math.round(s)} sn`;
    const m = Math.floor(s/60), r = Math.round(s%60);
    return `${m} dk ${r} sn`;
  }
  function renderTable(target, rows, nameKey, valueKey, emptyText) {
    if (!rows || !rows.length) { $(target).innerHTML = `<p class="muted">${emptyText}</p>`; return; }
    $(target).innerHTML = `<table><thead><tr><th>Öğe</th><th>Sayı</th></tr></thead><tbody>${rows.map(r=>`<tr><td class="${nameKey==='asset'?'file-name':''}">${esc(r[nameKey] || '—')}</td><td>${fmt(r[valueKey])}</td></tr>`).join('')}</tbody></table>`;
  }
  function renderCountries(rows) {
    const el = $('#countriesList');
    if (!rows || !rows.length) { el.innerHTML = '<p class="muted">Henüz ülke verisi yok.</p>'; return; }
    const max = Math.max(...rows.map(r=>Number(r.c)||0),1);
    el.innerHTML = rows.slice(0,10).map((r,i)=>`<div class="rank-row"><span class="rank-num">${i+1}</span><span class="rank-name" title="${esc(r.country)}">${esc(r.country)}</span><b class="rank-value">${fmt(r.c)}</b><span class="bar"><i style="width:${Math.max(2,(Number(r.c)||0)/max*100)}%"></i></span></div>`).join('');
  }
  function renderChart(rows) {
    if (!window.Chart) return;
    const map = new Map((rows||[]).map(x=>[x.day,Number(x.c)||0]));
    const labels=[], values=[];
    for(let i=29;i>=0;i--){const d=new Date(Date.now()-i*86400000).toISOString().slice(0,10);labels.push(new Date(d+'T00:00:00Z').toLocaleDateString('tr-TR',{day:'2-digit',month:'short',timeZone:'UTC'}));values.push(map.get(d)||0);}
    if(chart) chart.destroy();
    chart = new Chart($('#viewsChart'), {type:'line',data:{labels,datasets:[{data:values,label:'Görüntüleme',borderColor:'#5a9aff',backgroundColor:'rgba(70,139,255,.14)',fill:true,tension:.35,borderWidth:2,pointRadius:2,pointBackgroundColor:'#67d8e8'}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{mode:'index',intersect:false}},scales:{x:{grid:{display:false},ticks:{color:'#8195b3',maxTicksLimit:8}},y:{beginAtZero:true,grid:{color:'rgba(135,160,195,.12)'},ticks:{color:'#8195b3',precision:0}}}}});
  }
  async function loadAll() {
    $('#connectionStatus').textContent = 'Veriler yükleniyor…';
    const [stats, downloads, settings] = await Promise.all([
      request('/api/stats'), request('/api/downloads'), request('/api/settings')
    ]);
    $('#viewsTotal').textContent = fmt(stats.total);
    $('#viewsToday').textContent = fmt(stats.today);
    $('#views30').textContent = fmt((stats.daily||[]).reduce((a,x)=>a+(Number(x.c)||0),0));
    $('#downloadsTotal').textContent = fmt(downloads.total);
    $('#averageDuration').textContent = duration(stats.average_seconds);
    $('#completedSessions').textContent = `Tamamlanan oturum: ${fmt(stats.completed_sessions)}`;
    renderChart(stats.daily); renderCountries(stats.countries);
    renderTable('#pagesTable', (stats.paths||[]).map(x=>({...x,path:x.path,c:x.c})), 'path','c','Henüz sayfa verisi yok.');
    renderTable('#assetsTable', (downloads.assets||[]).map(x=>({...x,asset:`${x.tag} · ${x.asset}`,c:x.downloads})), 'asset','c','GitHub sürüm dosyası bulunamadı.');
    const enabled = settings.maintenance === '1';
    $('#maintenanceToggle').checked = enabled;
    $('#maintenanceLabel').textContent = enabled ? 'Açık' : 'Kapalı';
    $('#maintenanceState').textContent = enabled ? 'Bakım modu açık' : 'Site normal çalışıyor';
    $('#maintenanceState').style.borderColor = enabled ? '#8b6030' : '#285b51';
    $('#updatedAt').textContent = 'Güncellendi: ' + new Date().toLocaleTimeString('tr-TR');
    $('#footerTime').textContent = new Date().toLocaleString('tr-TR');
    $('#connectionStatus').textContent = 'Bağlantı aktif';
  }
  $('#maintenanceToggle').addEventListener('change', () => {
    $('#maintenanceLabel').textContent = $('#maintenanceToggle').checked ? 'Açık' : 'Kapalı';
    $('#maintenanceMessage').textContent = 'Henüz kaydedilmedi.';
  });
  $('#saveMaintenance').addEventListener('click', async () => {
    const btn = $('#saveMaintenance'); btn.disabled = true;
    try {
      await request('/api/settings',{method:'PUT',body:{key:'maintenance',value:$('#maintenanceToggle').checked?'1':'0'}});
      $('#maintenanceMessage').textContent = 'Bakım modu ayarı kaydedildi.';
      toast('Ayar kaydedildi.'); await loadAll();
    } catch(e) { $('#maintenanceMessage').textContent=e.message; toast(e.message,true); }
    finally { btn.disabled=false; }
  });
  async function boot() {
    if (!getToken()) return showLogin();
    try { await request('/api/auth/me'); showDashboard(); await loadAll(); }
    catch (_) { clearToken(); showLogin('Oturum doğrulanamadı. Tekrar giriş yapın.'); }
  }
  boot().catch(e=>{showLogin(e.message);});
})();
