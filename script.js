/**
 * KSP Amanah Digital — UI + data Supabase
 */

(function () {
  'use strict';

  var cache = { anggota: [], simpanan: [], pinjaman: [], angsuran: [], ringkasanJatuhTempo: null };
  var CACHE_TTL_MS = 45000;
  var CACHE_STALE_MS = 15000;
  var TABLE_COLS = {
    anggota: 'id, no_anggota, nama, alamat, no_hp, tgl_gabung, status, user_id',
    simpanan: 'id, id_anggota, jenis, jumlah, tanggal, status',
    pinjaman: 'id, id_anggota, jumlah_pinjam, tenor, tgl_pinjam, sisa_angsuran, status',
    v_angsuran:
      'id, id_pinjaman, no_angsuran, jatuh_tempo, jumlah_tagihan, jumlah_dibayar, tgl_bayar, sisa_tagihan, status_bayar, id_anggota, tenor, tgl_pinjam, no_anggota, nama_anggota',
  };

  function db() {
    return window.kspClient;
  }

  function getData(key) {
    return cache[key] || [];
  }

  function cacheStorageKey() {
    return window.kspUserId ? 'ksp_cache_v1_' + window.kspUserId : '';
  }

  function readUserCache() {
    var key = cacheStorageKey();
    if (!key) return {};
    try {
      var raw = sessionStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function writeUserCache(store) {
    var key = cacheStorageKey();
    if (!key) return;
    try {
      sessionStorage.setItem(key, JSON.stringify(store));
    } catch (_) {
      /* abaikan quota */
    }
  }

  function getCachedSlice(name) {
    var store = readUserCache();
    var entry = store[name];
    if (!entry || !entry.ts) return null;
    var age = Date.now() - entry.ts;
    if (age > CACHE_TTL_MS) return null;
    return { data: entry.data, stale: age > CACHE_STALE_MS };
  }

  function setCachedSlice(name, data) {
    cache[name] = data;
    var store = readUserCache();
    store[name] = { ts: Date.now(), data: data };
    writeUserCache(store);
  }

  function invalidateCache(names) {
    var store = readUserCache();
    if (!names || !names.length) {
      store = {};
    } else {
      names.forEach(function (n) {
        delete store[n];
      });
    }
    writeUserCache(store);
  }

  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var ctx = this;
      var args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () {
        fn.apply(ctx, args);
      }, wait || 200);
    };
  }

  function showLoading() {
    /* Non-blocking: skeleton loading dipakai di tiap komponen agar halaman tidak terkunci */
  }

  function renderKpiSkeleton(containerId, count) {
    var el = document.getElementById(containerId);
    if (!el) return;
    var n = count || 4;
    var html = '';
    for (var i = 0; i < n; i++) {
      html +=
        '<article class="glass-panel kpi-card" aria-busy="true">' +
        '<span class="skeleton-line skeleton-line--sm"></span>' +
        '<span class="skeleton-line skeleton-line--lg"></span>' +
        '<span class="skeleton-line skeleton-line--sm"></span>' +
        '</article>';
    }
    el.innerHTML = html;
  }

  function renderTableSkeleton(tbodyId, cols, rows) {
    var tbody = document.getElementById(tbodyId);
    if (!tbody) return;
    var r = rows || 4;
    var c = cols || 5;
    var html = '';
    for (var i = 0; i < r; i++) {
      html += '<tr>';
      for (var j = 0; j < c; j++) {
        html += '<td><span class="skeleton-line"></span></td>';
      }
      html += '</tr>';
    }
    tbody.innerHTML = html;
  }

  function renderErrorState(el, message, onRetry) {
    if (!el) return;
    el.innerHTML =
      '<div class="error-state">' +
      '<div class="error-state__title">Gagal memuat data</div>' +
      '<p class="error-state__text">' +
      escapeHtml(message || 'Terjadi gangguan koneksi ke server.') +
      '</p>' +
      '<button type="button" class="btn btn--outline btn--sm js-retry-btn">Coba Lagi</button>' +
      '</div>';
    var btn = el.querySelector('.js-retry-btn');
    if (btn && typeof onRetry === 'function') {
      btn.addEventListener('click', onRetry);
    }
  }

  function renderTableError(tbodyId, cols, message, onRetry) {
    var tbody = document.getElementById(tbodyId);
    if (!tbody) return;
    tbody.innerHTML =
      '<tr><td colspan="' +
      (cols || 6) +
      '"><div class="error-state">' +
      '<div class="error-state__title">Gagal memuat data</div>' +
      '<p class="error-state__text">' +
      escapeHtml(message || 'Terjadi gangguan koneksi ke server.') +
      '</p>' +
      '<button type="button" class="btn btn--outline btn--sm js-retry-btn">Coba Lagi</button>' +
      '</div></td></tr>';
    var btn = tbody.querySelector('.js-retry-btn');
    if (btn && typeof onRetry === 'function') {
      btn.addEventListener('click', onRetry);
    }
  }

  async function fetchTable(name, forceRefresh) {
    if (!forceRefresh) {
      var hit = getCachedSlice(name);
      if (hit) {
        cache[name] = hit.data;
        return hit.data;
      }
    }
    var client = db();
    if (!client) throw new Error('Klien Supabase belum siap.');
    var cols = TABLE_COLS[name] || '*';
    var result = await client.from(name).select(cols).order('id', { ascending: true });
    if (result.error) throw result.error;
    var rows = result.data || [];
    setCachedSlice(name, rows);
    return rows;
  }

  async function ensureTables(names, forceRefresh) {
    var results = await Promise.all(
      names.map(function (n) {
        return fetchTable(n, forceRefresh);
      })
    );
    return results;
  }

  async function loadAll(forceRefresh) {
    try {
      await ensureTables(['anggota', 'simpanan', 'pinjaman'], forceRefresh !== false);
    } catch (err) {
      showToast((err && err.message) || 'Gagal memuat data dari database.', 'error');
      throw err;
    }
  }

  async function syncNavBadgesLightweight() {
    try {
      var agHit = getCachedSlice('anggota');
      var simHit = getCachedSlice('simpanan');
      var pinHit = getCachedSlice('pinjaman');
      if (agHit) cache.anggota = agHit.data;
      if (simHit) cache.simpanan = simHit.data;
      if (pinHit) cache.pinjaman = pinHit.data;

      var tasks = [];
      if (!agHit && document.getElementById('navAnggotaCount')) {
        tasks.push(
          db()
            .from('anggota')
            .select('id', { count: 'exact', head: true })
            .then(function (r) {
              if (!r.error && typeof r.count === 'number') {
                var el = document.getElementById('navAnggotaCount');
                if (el) el.textContent = r.count.toLocaleString('id-ID');
              }
            })
        );
      } else {
        updateNavAnggotaCount();
      }

      if ((!simHit || !pinHit) && document.getElementById('navPengajuanCount')) {
        tasks.push(
          Promise.all([
            simHit
              ? Promise.resolve({ count: simHit.data.filter(function (s) { return s.status === 'Menunggu'; }).length })
              : db().from('simpanan').select('id', { count: 'exact', head: true }).eq('status', 'Menunggu'),
            pinHit
              ? Promise.resolve({ count: pinHit.data.filter(function (p) { return p.status === 'Diajukan'; }).length })
              : db().from('pinjaman').select('id', { count: 'exact', head: true }).eq('status', 'Diajukan'),
          ]).then(function (res) {
            var total = Number((res[0] && res[0].count) || 0) + Number((res[1] && res[1].count) || 0);
            document.querySelectorAll('#navPengajuanCount').forEach(function (el) {
              el.textContent = String(total);
            });
          })
        );
      } else {
        updateNavPengajuanCount();
      }

      if (tasks.length) await Promise.all(tasks);
    } catch (_) {
      /* badge count gagal tidak menghalangi halaman */
    }
  }

  /* ——— Format helpers ——— */
  function formatRupiah(n) {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(n);
  }

  function parseYMD(dateStr) {
    var s = String(dateStr || '').slice(0, 10);
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function formatYMD(date) {
    var d = date instanceof Date ? date : new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }

  function todayWIB() {
    var s = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    var map = {};
    parts.forEach(function (p) {
      map[p.type] = p.value;
    });
    return map.year + '-' + map.month + '-' + map.day;
  }

  function addDays(dateStr, n) {
    var d = parseYMD(dateStr);
    if (!d) return '';
    d.setDate(d.getDate() + Number(n || 0));
    return formatYMD(d);
  }

  function selisihHari(dateStr) {
    var target = parseYMD(dateStr);
    var today = parseYMD(todayWIB());
    if (!target || !today) return 0;
    return Math.round((target.getTime() - today.getTime()) / 86400000);
  }

  function labelJatuhTempo(dateStr) {
    var diff = selisihHari(dateStr);
    if (diff === 0) return 'Hari ini';
    if (diff < 0) return 'Telat ' + Math.abs(diff) + ' hari';
    return diff + ' hari lagi';
  }

  function dueLabelHtml(dateStr) {
    var diff = selisihHari(dateStr);
    var cls = diff < 0 ? 'due-label--overdue' : diff === 0 ? 'due-label--today' : diff <= 7 ? 'due-label--soon' : 'due-label--ok';
    return '<span class="due-label ' + cls + '">' + escapeHtml(labelJatuhTempo(dateStr)) + '</span>';
  }

  function formatDateId(iso) {
    if (!iso) return '—';
    var ymd = parseYMD(iso);
    var d = ymd && String(iso).length <= 10 ? ymd : new Date(String(iso).includes('T') ? iso : iso + 'T00:00:00');
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function initials(name) {
    return (name || '?')
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }

  /* ——— CSS token reader ——— */
  function cssVar(name, fallback) {
    var val = getComputedStyle(document.documentElement).getPropertyValue(name);
    return val ? val.trim() : fallback || '';
  }

  /* ——— Toast ——— */
  function toastIconSvg(kind) {
    if (kind === 'error') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
    }
    if (kind === 'info') {
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><polyline points="9 12 11.5 14.5 16 9.5"/></svg>';
  }

  function showToast(message, type) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const kind = type || 'success';
    const el = document.createElement('div');
    el.className = 'toast toast--' + kind;
    const icon = document.createElement('span');
    icon.className = 'toast__icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = toastIconSvg(kind);
    const msg = document.createElement('span');
    msg.className = 'toast__msg';
    msg.textContent = message;
    el.appendChild(icon);
    el.appendChild(msg);
    container.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 3200);
  }

  /* ——— Confirm modal ——— */
  let confirmResolve = null;

  function openConfirm(title, text, okLabel) {
    return new Promise(function (resolve) {
      const backdrop = document.getElementById('confirmModal');
      const titleEl = document.getElementById('confirmModalTitle');
      const textEl = document.getElementById('confirmModalText');
      const okBtn = document.getElementById('confirmModalOk');
      if (!backdrop) {
        resolve(window.confirm(text || title));
        return;
      }
      confirmResolve = resolve;
      if (titleEl) titleEl.textContent = title || 'Konfirmasi';
      if (textEl) textEl.textContent = text || 'Apakah Anda yakin?';
      if (okBtn && okLabel) okBtn.textContent = okLabel;
      backdrop.classList.add('is-open');
      backdrop.setAttribute('aria-hidden', 'false');
    });
  }

  function closeConfirm(result) {
    const backdrop = document.getElementById('confirmModal');
    if (backdrop) {
      backdrop.classList.remove('is-open');
      backdrop.setAttribute('aria-hidden', 'true');
    }
    if (confirmResolve) {
      confirmResolve(result);
      confirmResolve = null;
    }
  }

  /* ——— Sidebar mobile & nav groups ——— */
  function initLayout() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');
    const menuToggle = document.getElementById('menuToggle');

    function openSidebar() {
      sidebar?.classList.add('is-open');
      overlay?.classList.add('is-visible');
      document.body.style.overflow = 'hidden';
    }

    function closeSidebar() {
      sidebar?.classList.remove('is-open');
      overlay?.classList.remove('is-visible');
      document.body.style.overflow = '';
    }

    menuToggle?.addEventListener('click', function () {
      if (sidebar?.classList.contains('is-open')) closeSidebar();
      else openSidebar();
    });

    overlay?.addEventListener('click', closeSidebar);

    document.querySelectorAll('.nav__group-toggle').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const group = btn.closest('.nav__group');
        const open = group?.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });

    document.querySelectorAll('.nav__link, .nav__sublink').forEach(function (link) {
      link.addEventListener('click', function () {
        if (window.innerWidth <= 900) closeSidebar();
      });
    });

    document.getElementById('confirmModalCancel')?.addEventListener('click', function () {
      closeConfirm(false);
    });
    document.getElementById('confirmModalOk')?.addEventListener('click', function () {
      closeConfirm(true);
    });
    document.getElementById('confirmModal')?.addEventListener('click', function (e) {
      if (e.target.id === 'confirmModal') closeConfirm(false);
    });

    document.getElementById('btnUnduhLaporan')?.addEventListener('click', function () {
      window.location.href = 'laporan.html';
    });

    highlightNav();
  }

  function highlightNav() {
    const page =
      (document.body && document.body.dataset && document.body.dataset.page) ||
      (typeof window.currentPage === 'function' ? window.currentPage() : '');
    if (!page) return;
    const navKey = page === 'pinjaman-detail' ? 'pinjaman' : page === 'form-anggota' ? 'anggota' : page;

    document.querySelectorAll('.nav__link, .nav__sublink').forEach(function (el) {
      el.classList.remove('is-active');
    });

    const active = document.querySelector('[data-nav="' + navKey + '"]');
    if (active) {
      active.classList.add('is-active');
      const group = active.closest('.nav__group');
      if (group) {
        group.classList.add('is-open');
        const toggle = group.querySelector('.nav__group-toggle');
        toggle?.setAttribute('aria-expanded', 'true');
      }
    }
  }

  function updateNavAnggotaCount() {
    const el = document.getElementById('navAnggotaCount');
    if (!el) return;
    el.textContent = getData('anggota').length.toLocaleString('id-ID');
  }

  function pendingPengajuanCount() {
    var sim = getData('simpanan').filter(function (s) {
      return s.status === 'Menunggu';
    }).length;
    var pin = getData('pinjaman').filter(function (p) {
      return p.status === 'Diajukan';
    }).length;
    return sim + pin;
  }

  function updateNavPengajuanCount() {
    document.querySelectorAll('#navPengajuanCount').forEach(function (el) {
      el.textContent = String(pendingPengajuanCount());
    });
  }

  function isSimpananCounted(s) {
    return !s.status || s.status === 'Disetujui';
  }

  function isPinjamanCounted(p) {
    return p.status === 'Lancar' || p.status === 'Menunggak' || p.status === 'Lunas';
  }

  function isPinjamanAktif(p) {
    return p.status === 'Lancar' || p.status === 'Menunggak';
  }

  function isPinjamanApproved(p) {
    return isPinjamanAktif(p) || p.status === 'Lunas';
  }

  function supabaseError(err) {
    if (!err) return 'Terjadi kesalahan.';
    return err.message || err.error_description || err.details || String(err);
  }

  async function updateById(table, id, patch) {
    var result = await db().from(table).update(patch).eq('id', id).select('id');
    if (result.error) throw result.error;
    var n = Array.isArray(result.data) ? result.data.length : 0;
    if (!n) throw new Error('Tidak ada baris yang berubah.');
    return n;
  }

  function findAnggota(id) {
    return getData('anggota').find(function (a) {
      return a.id === Number(id);
    });
  }

  function formatLocalDate(date) {
    var d = date instanceof Date ? date : new Date();
    var month = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + month + '-' + day;
  }

  function localDateKey(value) {
    if (!value) return '';
    var s = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var d = new Date(s);
    if (isNaN(d.getTime())) return '';
    return formatLocalDate(d);
  }

  function todayISO() {
    return todayWIB();
  }

  function firstOfMonthISO() {
    return todayWIB().slice(0, 7) + '-01';
  }

  function inDateRange(iso, from, to) {
    if (!from && !to) return true;
    var d = localDateKey(iso);
    if (!d) return false;
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  }

  function listMonths(from, to) {
    var end = to ? new Date(to + 'T00:00:00') : new Date();
    var start;
    if (from) {
      start = new Date(from + 'T00:00:00');
    } else {
      start = new Date(end.getFullYear(), end.getMonth() - 5, 1);
    }
    start = new Date(start.getFullYear(), start.getMonth(), 1);
    var last = new Date(end.getFullYear(), end.getMonth(), 1);
    var months = [];
    var cur = start;
    while (cur <= last) {
      months.push(cur.getFullYear() + '-' + String(cur.getMonth() + 1).padStart(2, '0'));
      cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
    }
    return months.length ? months : [todayISO().slice(0, 7)];
  }

  function parseNominal(value) {
    return Number(String(value || '').replace(/[^\d]/g, '')) || 0;
  }

  function bindRupiahInput(el) {
    if (!el) return;
    el.addEventListener('input', function () {
      var n = parseNominal(el.value);
      el.value = n ? n.toLocaleString('id-ID') : '';
    });
  }

  async function fillAktifAnggotaSelect(selectEl) {
    if (!selectEl) return;
    try {
      var result = await db().from('anggota').select('id, nama, no_anggota, status').eq('status', 'Aktif').order('nama');
      if (result.error) throw result.error;
      var options = (result.data || [])
        .map(function (a) {
          return '<option value="' + a.id + '">' + a.nama + ' (' + a.no_anggota + ')</option>';
        })
        .join('');
      selectEl.innerHTML = '<option value="">Pilih anggota aktif</option>' + options;
    } catch (err) {
      showToast((err && err.message) || 'Gagal memuat daftar anggota aktif.', 'error');
    }
  }

  function openFormModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.add('is-open');
    el.setAttribute('aria-hidden', 'false');
  }

  function closeFormModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('is-open');
    el.setAttribute('aria-hidden', 'true');
  }

  function badgeStatusBayar(status) {
    var map = {
      Lunas: 'success',
      'Dibayar Sebagian': 'info',
      'Belum Bayar': 'muted',
      Terlambat: 'danger',
    };
    var cls = map[status] || 'muted';
    return '<span class="badge badge--' + cls + '"><span class="badge__dot"></span>' + escapeHtml(status || '—') + '</span>';
  }

  async function refreshStatusPinjamanQuiet() {
    try {
      var client = db();
      if (!client) return 0;
      var res = await client.rpc('refresh_status_pinjaman');
      if (res && res.error) {
        console.warn('refresh_status_pinjaman gagal:', res.error);
        return 0;
      }
      return Number((res && res.data) || 0);
    } catch (err) {
      console.warn('refresh_status_pinjaman gagal:', err);
      return 0;
    }
  }

  async function fetchRingkasanJatuhTempo() {
    var client = db();
    if (!client) throw new Error('Klien Supabase belum siap.');
    var res = await client.rpc('ringkasan_jatuh_tempo');
    if (res.error) throw res.error;
    var row = Array.isArray(res.data) ? res.data[0] : res.data;
    return (
      row || {
        jatuh_tempo_hari_ini: 0,
        jatuh_tempo_7_hari: 0,
        terlambat: 0,
        anggota_terlambat: 0,
        total_tunggakan: 0,
      }
    );
  }

  async function fetchAngsuran(opts) {
    var client = db();
    if (!client) throw new Error('Klien Supabase belum siap.');
    var o = opts || {};
    var query = client.from('v_angsuran').select(TABLE_COLS.v_angsuran);
    if (o.idPinjaman != null) query = query.eq('id_pinjaman', Number(o.idPinjaman));
    if (o.idAnggota != null) query = query.eq('id_anggota', Number(o.idAnggota));
    if (o.unpaidOnly) query = query.gt('sisa_tagihan', 0);
    if (o.orderBy === 'jatuh_tempo') {
      query = query.order('jatuh_tempo', { ascending: true }).order('no_angsuran', { ascending: true });
    } else {
      query = query.order('no_angsuran', { ascending: true });
    }
    var res = await query;
    if (res.error) throw res.error;
    return res.data || [];
  }

  function renderProgressCell(lunas, total) {
    if (!total) return '—';
    var pct = Math.round((lunas / total) * 100);
    return (
      '<div class="progress-cell">' +
      '<span class="progress-cell__text">' +
      lunas +
      '/' +
      total +
      ' lunas</span>' +
      '<div class="progress-bar" aria-hidden="true"><div class="progress-bar__fill" style="width:' +
      pct +
      '%"></div></div></div>'
    );
  }

  function groupAngsuranByPinjaman(rows) {
    var map = {};
    (rows || []).forEach(function (r) {
      var pid = Number(r.id_pinjaman);
      if (!map[pid]) map[pid] = { total: 0, lunas: 0, rows: [] };
      map[pid].total += 1;
      if (r.status_bayar === 'Lunas') map[pid].lunas += 1;
      map[pid].rows.push(r);
    });
    return map;
  }

  var activePayRow = null;
  var activePaySuccess = null;

  function ensureCatatPembayaranModal() {
    var existing = document.getElementById('modalCatatPembayaran');
    if (existing) return existing;
    var wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.id = 'modalCatatPembayaran';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'modalCatatPembayaranTitle');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML =
      '<div class="glass-panel modal modal--form">' +
      '<h2 class="modal__title" id="modalCatatPembayaranTitle">Catat Pembayaran</h2>' +
      '<p class="modal__text" id="bayarInfoText">—</p>' +
      '<form id="formCatatPembayaran" novalidate>' +
      '<div class="form-group">' +
      '<label class="form-label" for="bayar_jumlah">Jumlah Pembayaran <span>*</span></label>' +
      '<input class="form-input" type="text" inputmode="numeric" id="bayar_jumlah" required>' +
      '<span class="form-hint" id="bayarJumlahHint"></span>' +
      '<span class="form-error" data-error="bayar_jumlah"></span>' +
      '</div>' +
      '<div class="form-group">' +
      '<label class="form-label" for="bayar_tanggal">Tanggal Bayar <span>*</span></label>' +
      '<input class="form-input" type="date" id="bayar_tanggal" required>' +
      '<span class="form-error" data-error="bayar_tanggal"></span>' +
      '</div>' +
      '<p class="login-error" id="bayarServerError" hidden></p>' +
      '<div class="modal__actions" style="margin-top: 0.75rem;">' +
      '<button type="button" class="btn btn--ghost btn--sm" id="bayarCancelBtn">Batal</button>' +
      '<button type="submit" class="btn btn--primary btn--sm" id="bayarSubmitBtn">Simpan Pembayaran</button>' +
      '</div></form></div>';
    document.body.appendChild(wrap);

    bindRupiahInput(document.getElementById('bayar_jumlah'));
    document.getElementById('bayarCancelBtn')?.addEventListener('click', function () {
      closeFormModal('modalCatatPembayaran');
    });
    wrap.addEventListener('click', function (e) {
      if (e.target.id === 'modalCatatPembayaran') closeFormModal('modalCatatPembayaran');
    });

    document.getElementById('formCatatPembayaran')?.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!activePayRow) return;
      var jumlah = parseNominal(document.getElementById('bayar_jumlah').value);
      var tanggal = document.getElementById('bayar_tanggal').value;
      var maxBayar = Number(activePayRow.sisa_tagihan || 0);
      var today = todayWIB();
      var serverErr = document.getElementById('bayarServerError');
      if (serverErr) {
        serverErr.hidden = true;
        serverErr.textContent = '';
      }
      setFieldError('bayar_jumlah', '');
      setFieldError('bayar_tanggal', '');

      var valid = true;
      if (jumlah < 1) {
        setFieldError('bayar_jumlah', 'Jumlah pembayaran minimal Rp 1.');
        valid = false;
      } else if (jumlah > maxBayar) {
        setFieldError('bayar_jumlah', 'Jumlah melebihi sisa tagihan (' + formatRupiah(maxBayar) + ').');
        valid = false;
      }
      if (!tanggal) {
        setFieldError('bayar_tanggal', 'Tanggal bayar wajib diisi.');
        valid = false;
      } else if (tanggal > today) {
        setFieldError('bayar_tanggal', 'Tanggal bayar tidak boleh melebihi hari ini.');
        valid = false;
      }
      if (!valid) return;

      var submitBtn = document.getElementById('bayarSubmitBtn');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.classList.add('is-loading');
      }
      try {
        var res = await db().rpc('catat_pembayaran', {
          p_id_angsuran: Number(activePayRow.id),
          p_jumlah: jumlah,
          p_tanggal: tanggal || null,
        });
        if (res.error) throw res.error;
        closeFormModal('modalCatatPembayaran');
        invalidateCache(['pinjaman', 'angsuran', 'ringkasanJatuhTempo']);
        showToast('Pembayaran angsuran berhasil dicatat.', 'success');
        if (typeof activePaySuccess === 'function') {
          await activePaySuccess();
        }
      } catch (err) {
        var msg = supabaseError(err) || 'Gagal mencatat pembayaran.';
        if (serverErr) {
          serverErr.hidden = false;
          serverErr.textContent = msg;
        }
        showToast(msg, 'error');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.classList.remove('is-loading');
        }
      }
    });

    return wrap;
  }

  function openCatatPembayaranModal(row, onSuccess) {
    if (!row) return;
    ensureCatatPembayaranModal();
    activePayRow = row;
    activePaySuccess = onSuccess || null;
    var sisa = Number(row.sisa_tagihan || 0);
    var today = todayWIB();
    var infoEl = document.getElementById('bayarInfoText');
    var jumlahEl = document.getElementById('bayar_jumlah');
    var hintEl = document.getElementById('bayarJumlahHint');
    var tglEl = document.getElementById('bayar_tanggal');
    var serverErr = document.getElementById('bayarServerError');

    if (infoEl) {
      infoEl.textContent =
        (row.nama_anggota || 'Anggota') +
        (row.no_anggota ? ' (' + row.no_anggota + ')' : '') +
        ' · Angsuran ke-' +
        row.no_angsuran +
        ' · Sisa tagihan: ' +
        formatRupiah(sisa);
    }
    if (jumlahEl) jumlahEl.value = sisa > 0 ? sisa.toLocaleString('id-ID') : '';
    if (hintEl) hintEl.textContent = 'Maksimal ' + formatRupiah(sisa);
    if (tglEl) {
      tglEl.value = today;
      tglEl.max = today;
    }
    if (serverErr) {
      serverErr.hidden = true;
      serverErr.textContent = '';
    }
    setFieldError('bayar_jumlah', '');
    setFieldError('bayar_tanggal', '');
    openFormModal('modalCatatPembayaran');
  }

  function statusBadge(status) {
    var map = {
      Aktif: 'success',
      Nonaktif: 'muted',
      Menunggu: 'warning',
      Diajukan: 'warning',
      Disetujui: 'success',
      Lancar: 'info',
      Menunggak: 'danger',
      Lunas: 'success',
      Ditolak: 'danger',
      Selesai: 'success',
      Tertunda: 'warning',
    };
    var cls = map[status] || 'muted';
    var dot = cls === 'success' || cls === 'muted' ? '<span class="badge__dot"></span>' : '';
    return '<span class="badge badge--' + cls + '">' + dot + (status || '—') + '</span>';
  }

  function statusCell(status) {
    var html = statusBadge(status);
    if (status === 'Menunggu' || status === 'Diajukan') {
      html += '<div class="cell-user__sub">Menunggu persetujuan pengurus</div>';
    }
    return html;
  }

  /* ——— Dashboard ——— */
  function renderKetuaJatuhTempoSection(ringkasan, angsuranRows) {
    var kpiJt = document.getElementById('ketuaJatuhTempoKpi');
    if (kpiJt && ringkasan) {
      var hariIni = Number(ringkasan.jatuh_tempo_hari_ini || 0);
      var tujuhHari = Number(ringkasan.jatuh_tempo_7_hari || 0);
      var terlambat = Number(ringkasan.terlambat || 0);
      var anggotaTelat = Number(ringkasan.anggota_terlambat || 0);
      var totalTunggak = Number(ringkasan.total_tunggakan || 0);
      kpiJt.innerHTML =
        kpiCard('Jatuh Tempo Hari Ini', hariIni + ' Angsuran', 'Tagihan jatuh tempo hari ini', '', 'gold', 'alert') +
        kpiCard('7 Hari ke Depan', tujuhHari + ' Angsuran', 'Mendekati jatuh tempo', '', 'info', 'loan') +
        kpiCard('Terlambat', terlambat + ' Angsuran', anggotaTelat + ' anggota', 'down', 'red', 'alert') +
        kpiCard('Total Tunggakan', formatRupiah(totalTunggak), 'Akumulasi angsuran terlambat', 'down', 'red', 'alert', true);
    }
    var terlambatBody = document.getElementById('ketuaTerlambatBody');
    if (terlambatBody) {
      var today = todayWIB();
      var overdue = (angsuranRows || [])
        .filter(function (r) {
          return Number(r.sisa_tagihan || 0) > 0 && String(r.jatuh_tempo || '').slice(0, 10) < today;
        })
        .sort(function (a, b) {
          return String(a.jatuh_tempo || '').localeCompare(String(b.jatuh_tempo || '')) || Number(a.no_angsuran || 0) - Number(b.no_angsuran || 0);
        });
      terlambatBody.innerHTML = overdue.length
        ? overdue
            .map(function (r) {
              return (
                '<tr><td><div class="cell-user__name">' +
                escapeHtml(r.nama_anggota || '—') +
                '</div><div class="cell-user__sub">' +
                escapeHtml(r.no_anggota || '—') +
                '</div></td><td>PJ-' +
                String(r.id_pinjaman).padStart(4, '0') +
                '</td><td>Ke-' +
                r.no_angsuran +
                ' / ' +
                r.tenor +
                '</td><td><div>' +
                formatDateId(r.jatuh_tempo) +
                '</div>' +
                dueLabelHtml(r.jatuh_tempo) +
                '</td><td>' +
                formatRupiah(r.jumlah_tagihan) +
                '</td><td>' +
                formatRupiah(r.jumlah_dibayar) +
                '</td><td>' +
                formatRupiah(r.sisa_tagihan) +
                '</td><td>' +
                badgeStatusBayar(r.status_bayar) +
                '</td></tr>'
              );
            })
            .join('')
        : '<tr><td colspan="8">Tidak ada angsuran terlambat.</td></tr>';
    }
  }

  function renderStaffJatuhTempoStrip(ringkasan) {
    var el = document.getElementById('dashboardJatuhTempo');
    if (!el || !ringkasan) return;
    var hariIni = Number(ringkasan.jatuh_tempo_hari_ini || 0);
    var terlambat = Number(ringkasan.terlambat || 0);
    var anggotaTelat = Number(ringkasan.anggota_terlambat || 0);
    var tunggakan = Number(ringkasan.total_tunggakan || 0);
    el.innerHTML =
      '<a href="jatuh-tempo.html?tab=hari-ini" class="glass-panel kpi-card kpi-card--link">' +
      '<div class="kpi-card__label">Jatuh Tempo Hari Ini</div>' +
      '<div class="kpi-card__value">' +
      hariIni +
      ' Angsuran</div>' +
      '<div class="kpi-card__sub">Lihat jadwal jatuh tempo →</div>' +
      '<div class="kpi-card__icon kpi-card__icon--gold">' +
      kpiSvg('alert') +
      '</div></a>' +
      '<a href="jatuh-tempo.html?tab=terlambat" class="glass-panel kpi-card kpi-card--link">' +
      '<div class="kpi-card__label">Terlambat Bayar</div>' +
      '<div class="kpi-card__value kpi-card__value--danger">' +
      terlambat +
      ' Angsuran</div>' +
      '<div class="kpi-card__trend kpi-card__trend--down">' +
      anggotaTelat +
      ' anggota · Tunggakan ' +
      formatRupiah(tunggakan) +
      ' →</div>' +
      '<div class="kpi-card__icon kpi-card__icon--red">' +
      kpiSvg('alert') +
      '</div></a>';
  }

  async function initDashboard() {
    var kpiEl = document.getElementById('dashboardKpi');
    if (!kpiEl) return;

    var fromEl = document.getElementById('ketuaFilterDari');
    var toEl = document.getElementById('ketuaFilterSampai');
    var applyBtn = document.getElementById('ketuaFilterTerapkan');
    var errEl = document.getElementById('ketuaFilterError');
    var hasFilter = Boolean(fromEl && toEl);
    var isKetua = Boolean(document.getElementById('ketuaJatuhTempoKpi') || document.getElementById('ketuaTerlambatBody'));
    var isStaffDash = Boolean(document.getElementById('dashboardJatuhTempo'));

    var ringkasan = null;
    var angsuranRows = [];
    if (isStaffDash || isKetua) {
      try {
        var tasks = [fetchRingkasanJatuhTempo()];
        if (isKetua) tasks.push(fetchAngsuran({ unpaidOnly: true, orderBy: 'jatuh_tempo' }));
        var loaded = await Promise.all(tasks);
        ringkasan = loaded[0];
        cache.ringkasanJatuhTempo = ringkasan;
        if (isKetua) {
          angsuranRows = loaded[1] || [];
          cache.angsuran = angsuranRows;
        }
      } catch (err) {
        showToast(supabaseError(err) || 'Gagal memuat ringkasan jatuh tempo.', 'error');
      }
    }

    function render() {
      var from = hasFilter ? fromEl.value : '';
      var to = hasFilter ? toEl.value : '';
      if (hasFilter) {
        if (!from || !to) {
          if (errEl) errEl.textContent = 'Tanggal awal dan tanggal akhir wajib diisi.';
          return;
        }
        if (from > to) {
          if (errEl) errEl.textContent = 'Tanggal awal harus sebelum atau sama dengan tanggal akhir.';
          return;
        }
        if (errEl) errEl.textContent = '';
      }

      var anggota = getData('anggota');
      var simpanan = getData('simpanan').filter(function (s) {
        return isSimpananCounted(s) && inDateRange(s.tanggal, from || null, to || null);
      });
      var pinjaman = getData('pinjaman').filter(function (p) {
        return isPinjamanCounted(p) && inDateRange(p.tgl_pinjam, from || null, to || null);
      });

      var totalSimpanan = simpanan.reduce(function (s, x) {
        return s + Number(x.jumlah || 0);
      }, 0);
      var pinjamanAktif = pinjaman.filter(function (p) {
        return isPinjamanAktif(p);
      });
      var totalPinjaman = pinjamanAktif.reduce(function (s, p) {
        return s + Number(p.sisa_angsuran || 0);
      }, 0);
      var totalTunggak = 0;
      if (!hasFilter && ringkasan) {
        totalTunggak = Number(ringkasan.total_tunggakan || 0);
      } else if (isKetua && angsuranRows.length) {
        var loanIds = {};
        pinjaman.forEach(function (p) {
          loanIds[p.id] = true;
        });
        totalTunggak = angsuranRows
          .filter(function (r) {
            return loanIds[r.id_pinjaman] && r.status_bayar === 'Terlambat';
          })
          .reduce(function (s, r) {
            return s + Number(r.sisa_tagihan || 0);
          }, 0);
      } else {
        totalTunggak = pinjaman
          .filter(function (p) {
            return p.status === 'Menunggak';
          })
          .reduce(function (s, p) {
            return s + Number(p.sisa_angsuran || 0);
          }, 0);
      }
      var rasio = totalPinjaman ? ((totalTunggak / totalPinjaman) * 100).toFixed(1) : '0';
      var subSimpanan = hasFilter ? 'Pada rentang tanggal terpilih' : 'Akumulasi transaksi simpanan';

      kpiEl.innerHTML =
        kpiCard('Total Anggota', anggota.length.toLocaleString('id-ID') + ' Orang', anggota.filter(function (a) { return a.status === 'Aktif'; }).length + ' aktif', 'up', 'info', 'users') +
        kpiCard('Total Simpanan Kas', formatRupiah(totalSimpanan), subSimpanan, '', 'green', 'wallet') +
        kpiCard('Pinjaman Berjalan', formatRupiah(totalPinjaman), pinjamanAktif.length + ' pinjaman aktif', '', 'gold', 'loan') +
        kpiCard('Tunggakan (NPL)', formatRupiah(totalTunggak), 'Rasio ' + rasio + '%', 'down', 'red', 'alert', true);

      if (isStaffDash) renderStaffJatuhTempoStrip(ringkasan);
      if (isKetua) renderKetuaJatuhTempoSection(ringkasan, angsuranRows);
      renderRecentTransactions(anggota, simpanan, pinjaman);
      renderCharts(simpanan, pinjaman, from, to);
    }

    if (hasFilter) {
      var today = todayISO();
      if (!fromEl.value) fromEl.value = firstOfMonthISO();
      if (!toEl.value) toEl.value = today;
      toEl.max = today;
      applyBtn?.addEventListener('click', render);
    }
    render();
  }

  function kpiSvg(kind) {
    var icons = {
      users:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
      wallet:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/></svg>',
      loan:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
      alert:
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    };
    return icons[kind] || icons.users;
  }

  function kpiCard(label, value, sub, trend, iconType, iconName, dangerValue) {
    var trendHtml = '';
    if (trend === 'up') trendHtml = '<div class="kpi-card__trend kpi-card__trend--up">' + sub + '</div>';
    else if (trend === 'down') trendHtml = '<div class="kpi-card__trend kpi-card__trend--down">' + sub + '</div>';
    else trendHtml = '<div class="kpi-card__sub">' + sub + '</div>';
    var valClass = dangerValue ? ' kpi-card__value--danger' : '';
    return (
      '<article class="glass-panel kpi-card">' +
      '<div class="kpi-card__label">' +
      label +
      '</div>' +
      '<div class="kpi-card__value' +
      valClass +
      '">' +
      value +
      '</div>' +
      trendHtml +
      '<div class="kpi-card__icon kpi-card__icon--' +
      iconType +
      '">' +
      kpiSvg(iconName) +
      '</div></article>'
    );
  }

  function renderRecentTransactions(anggota, simpanan, pinjaman) {
    var tbody = document.getElementById('dashboardRecentTx');
    if (!tbody) return;
    var rows = simpanan
      .slice()
      .sort(function (a, b) {
        return new Date(b.tanggal) - new Date(a.tanggal);
      })
      .slice(0, 6)
      .map(function (s) {
        var ag = anggota.find(function (a) {
          return a.id === s.id_anggota;
        });
        return (
          '<tr><td><span class="data-table__link">TRX-S' +
          String(s.id).padStart(4, '0') +
          '</span></td><td><div class="cell-user"><div class="avatar">' +
          initials(ag?.nama) +
          '</div><div><div class="cell-user__name">' +
          (ag?.nama || '—') +
          '</div></div></div></td><td>Simpanan ' +
          s.jenis +
          '</td><td style="color:var(--success-ink);font-weight:600">' +
          formatRupiah(s.jumlah) +
          '</td><td>' +
          formatDateId(s.tanggal) +
          '</td><td>' +
          statusBadge(s.status || 'Disetujui') +
          '</td></tr>'
        );
      });
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6">Belum ada transaksi.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.join('');
  }

  var lastChartSignature = '';

  function renderCharts(simpanan, pinjaman, from, to) {
    var months = listMonths(from, to);
    var labels = months.map(function (ym) {
      var parts = ym.split('-');
      return new Date(Number(parts[0]), Number(parts[1]) - 1, 1).toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });
    });

    function sumJenis(jenis, ym) {
      return simpanan.reduce(function (s, x) {
        if (x.jenis !== jenis) return s;
        if (String(x.tanggal || '').slice(0, 7) !== ym) return s;
        return s + Number(x.jumlah || 0);
      }, 0);
    }

    var pokok = months.map(function (ym) {
      return sumJenis('Pokok', ym);
    });
    var wajib = months.map(function (ym) {
      return sumJenis('Wajib', ym);
    });
    var sukarela = months.map(function (ym) {
      return sumJenis('Sukarela', ym);
    });

    var totalSimpanan = simpanan.reduce(function (s, x) {
      return s + Number(x.jumlah || 0);
    }, 0);
    var lastMonth = months[months.length - 1];
    var inflow = simpanan.reduce(function (s, x) {
      if (String(x.tanggal || '').slice(0, 7) !== lastMonth) return s;
      return s + Number(x.jumlah || 0);
    }, 0);

    var avgEl = document.getElementById('statAvg');
    var inflowEl = document.getElementById('statInflow');
    var txEl = document.getElementById('statTx');
    if (avgEl) avgEl.textContent = formatRupiah(Math.round(totalSimpanan / Math.max(simpanan.length, 1)));
    if (inflowEl) inflowEl.textContent = formatRupiah(inflow);
    if (txEl) txEl.textContent = simpanan.length + ' transaksi';

    var desc = document.getElementById('chartSimpananDesc');
    if (desc && from && to) {
      desc.textContent = 'Periode ' + formatDateId(from) + ' s.d. ' + formatDateId(to);
    }

    var lancar = pinjaman.filter(function (p) {
      return p.status === 'Lancar';
    }).length;
    var menunggak = pinjaman.filter(function (p) {
      return p.status === 'Menunggak';
    }).length;
    var lunas = pinjaman.filter(function (p) {
      return p.status === 'Lunas';
    }).length;

    var sig = JSON.stringify({ labels: labels, pokok: pokok, wajib: wajib, sukarela: sukarela, l: lancar, m: menunggak, u: lunas });
    if (sig === lastChartSignature) {
      var existingLineCheck = document.getElementById('chartSimpanan') && typeof Chart !== 'undefined' && Chart.getChart ? Chart.getChart('chartSimpanan') : null;
      if (existingLineCheck) return;
    }
    lastChartSignature = sig;

    var lineCanvas = document.getElementById('chartSimpanan');
    if (lineCanvas && typeof Chart !== 'undefined') {
      var existingLine = typeof Chart.getChart === 'function' ? Chart.getChart(lineCanvas) : null;
      if (existingLine) existingLine.destroy();
      new Chart(lineCanvas, {
        type: 'line',
        data: {
          labels: labels,
          datasets: [
            {
              label: 'Pokok',
              data: pokok,
              borderColor: cssVar('--ink', '#323232'),
              backgroundColor: cssVar('--chart-line-pokok-fill', 'rgba(50, 50, 50, 0.10)'),
              fill: true,
              tension: 0.35,
            },
            {
              label: 'Wajib',
              data: wajib,
              borderColor: cssVar('--terracotta', '#B5654A'),
              backgroundColor: cssVar('--chart-line-wajib-fill', 'rgba(181, 101, 74, 0.14)'),
              fill: true,
              tension: 0.35,
            },
            {
              label: 'Sukarela',
              data: sukarela,
              borderColor: cssVar('--info', '#4F6B80'),
              backgroundColor: cssVar('--chart-line-sukarela-fill', 'rgba(79, 107, 128, 0.12)'),
              fill: true,
              tension: 0.35,
            },
          ],
        },
        options: chartLineOptions(),
      });
    }

    var colorLancar = cssVar('--info', '#4F6B80');
    var colorMenunggak = cssVar('--terracotta', '#B5654A');
    var colorLunas = cssVar('--sage', '#6F8F7A');

    var donutCanvas = document.getElementById('chartPinjaman');
    if (donutCanvas && typeof Chart !== 'undefined') {
      var existingDonut = typeof Chart.getChart === 'function' ? Chart.getChart(donutCanvas) : null;
      if (existingDonut) existingDonut.destroy();
      new Chart(donutCanvas, {
        type: 'doughnut',
        data: {
          labels: ['Lancar', 'Menunggak', 'Lunas'],
          datasets: [
            {
              data: [lancar, menunggak, lunas],
              backgroundColor: [colorLancar, colorMenunggak, colorLunas],
              borderColor: cssVar('--glass-bg-strong', 'rgba(255, 255, 255, 0.68)'),
              borderWidth: 2,
            },
          ],
        },
        options: chartDonutOptions(),
      });
    }

    var legend = document.getElementById('donutLegend');
    if (legend) {
      legend.innerHTML = [
        { label: 'Kolektibilitas Lancar', color: 'var(--info)', val: lancar },
        { label: 'Menunggak (Kol 2–4)', color: 'var(--terracotta)', val: menunggak },
        { label: 'Lunas', color: 'var(--sage)', val: lunas },
      ]
        .map(function (item) {
          return (
            '<div class="legend-item"><span class="legend-item__dot" style="background:' +
            item.color +
            '"></span>' +
            item.label +
            '<span class="legend-item__value">' +
            item.val +
            '</span></div>'
          );
        })
        .join('');
    }
  }

  function chartTooltipOptions() {
    return {
      backgroundColor: cssVar('--chart-tooltip-bg', 'rgba(255, 255, 255, 0.88)'),
      titleColor: cssVar('--ink', '#323232'),
      bodyColor: cssVar('--ink-muted', '#5B524B'),
      borderColor: cssVar('--chart-tooltip-border', 'rgba(50, 50, 50, 0.14)'),
      borderWidth: 1,
      padding: 10,
      cornerRadius: 12,
      displayColors: true,
    };
  }

  function chartLineOptions() {
    var tickColor = cssVar('--ink-muted', '#5B524B');
    var gridColor = cssVar('--chart-grid', 'rgba(50, 50, 50, 0.10)');
    var legendColor = cssVar('--ink', '#323232');
    return {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          ticks: { color: tickColor },
          grid: { color: gridColor },
        },
        y: {
          ticks: {
            color: tickColor,
            callback: function (v) {
              if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + ' jt';
              if (Math.abs(v) >= 1e3) return (v / 1e3).toFixed(0) + ' rb';
              return v;
            },
          },
          grid: { color: gridColor },
        },
      },
      plugins: {
        legend: {
          labels: { color: legendColor },
        },
        tooltip: chartTooltipOptions(),
      },
    };
  }

  function chartDonutOptions() {
    return {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '68%',
      plugins: {
        legend: { display: false },
        tooltip: chartTooltipOptions(),
      },
    };
  }

  /* ——— Anggota list ——— */
  var anggotaState = { page: 1, perPage: 8, search: '', status: '' };

  function initAnggotaPage() {
    var tbody = document.getElementById('anggotaTableBody');
    if (!tbody) return;

    renderAnggotaKpi();
    renderAnggotaTable();

    document.getElementById('anggotaSearch')?.addEventListener(
      'input',
      debounce(function (e) {
        anggotaState.search = e.target.value.trim().toLowerCase();
        anggotaState.page = 1;
        renderAnggotaTable();
      }, 200)
    );
    document.getElementById('anggotaFilterStatus')?.addEventListener('change', function (e) {
      anggotaState.status = e.target.value;
      anggotaState.page = 1;
      renderAnggotaTable();
    });

    tbody.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-delete-id]');
      if (!btn) return;
      var id = btn.getAttribute('data-delete-id');
      var row = findAnggota(id);
      openConfirm('Hapus Anggota', 'Hapus data "' + (row?.nama || '') + '"? Tindakan ini tidak dapat dibatalkan.').then(async function (ok) {
        if (!ok) return;
        showLoading(true);
        try {
          var result = await db().from('anggota').delete().eq('id', Number(id));
          if (result.error) throw result.error;
          invalidateCache(['anggota']);
          await ensureTables(['anggota'], true);
          showToast('Anggota berhasil dihapus.', 'success');
          updateNavAnggotaCount();
          renderAnggotaKpi();
          renderAnggotaTable();
        } catch (err) {
          showToast((err && err.message) || 'Gagal menghapus anggota.', 'error');
        } finally {
          showLoading(false);
        }
      });
    });

    document.getElementById('anggotaPagination')?.addEventListener('click', function (e) {
      var pageBtn = e.target.closest('[data-page]');
      if (!pageBtn) return;
      anggotaState.page = Number(pageBtn.getAttribute('data-page'));
      renderAnggotaTable();
    });
  }

  function filterAnggotaList() {
    return getData('anggota').filter(function (a) {
      var matchSearch =
        !anggotaState.search ||
        a.nama.toLowerCase().includes(anggotaState.search) ||
        a.no_anggota.toLowerCase().includes(anggotaState.search);
      var matchStatus = !anggotaState.status || a.status === anggotaState.status;
      return matchSearch && matchStatus;
    });
  }

  function renderAnggotaKpi() {
    var el = document.getElementById('anggotaKpi');
    if (!el) return;
    var all = getData('anggota');
    var aktif = all.filter(function (a) {
      return a.status === 'Aktif';
    }).length;
    var non = all.length - aktif;
    var pct = all.length ? ((aktif / all.length) * 100).toFixed(2) : '0';
    el.innerHTML =
      kpiCard('Total Anggota Terdaftar', all.length.toLocaleString('id-ID') + ' Orang', '+18 anggota bulan ini', 'up', 'info', '') +
      kpiCard('Anggota Aktif', aktif.toLocaleString('id-ID') + ' Orang', pct + '% dari total', '', 'green', '') +
      kpiCard('Anggota Nonaktif', non.toLocaleString('id-ID') + ' Orang', 'Belum menyetor > 6 bulan', '', 'red', '', false);
  }

  function renderAnggotaTable() {
    var tbody = document.getElementById('anggotaTableBody');
    var info = document.getElementById('anggotaPaginationInfo');
    var pag = document.getElementById('anggotaPagination');
    if (!tbody) return;

    var filtered = filterAnggotaList();
    var total = filtered.length;
    var pages = Math.ceil(total / anggotaState.perPage) || 1;
    if (anggotaState.page > pages) anggotaState.page = pages;
    var start = (anggotaState.page - 1) * anggotaState.perPage;
    var pageItems = filtered.slice(start, start + anggotaState.perPage);

    tbody.innerHTML = pageItems
      .map(function (a) {
        return (
          '<tr>' +
          '<td><a class="data-table__link" href="form-anggota.html?id=' +
          a.id +
          '">' +
          a.no_anggota +
          '</a></td>' +
          '<td><div class="cell-user"><div class="avatar">' +
          initials(a.nama) +
          '</div><div><div class="cell-user__name">' +
          a.nama +
          '</div></div></div></td>' +
          '<td>' +
          a.alamat +
          '</td>' +
          '<td>' +
          a.no_hp +
          '</td>' +
          '<td>' +
          formatDateId(a.tgl_gabung) +
          '</td>' +
          '<td>' +
          statusBadge(a.status) +
          '</td>' +
          '<td class="no-print"><div class="table-actions">' +
          '<a class="btn btn--ghost btn--sm btn--icon" href="form-anggota.html?id=' +
          a.id +
          '" title="Edit"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></a>' +
          '<button type="button" class="btn btn--danger btn--sm btn--icon" data-delete-id="' +
          a.id +
          '" title="Hapus"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>' +
          '</div></td></tr>'
        );
      })
      .join('');

    if (!pageItems.length) {
      tbody.innerHTML = '<tr><td colspan="7">Tidak ada data ditemukan.</td></tr>';
    }

    if (info) {
      var end = Math.min(start + anggotaState.perPage, total);
      info.textContent =
        total === 0
          ? 'Tidak ada anggota'
          : 'Menampilkan ' + (start + 1) + '–' + end + ' dari ' + total.toLocaleString('id-ID') + ' anggota';
    }

    if (pag) {
      var html = '';
      for (var i = 1; i <= Math.min(pages, 5); i++) {
        html +=
          '<button type="button" class="pagination__page' +
          (i === anggotaState.page ? ' is-active' : '') +
          '" data-page="' +
          i +
          '">' +
          i +
          '</button>';
      }
      if (pages > 5) html += '<span style="padding:0 0.25rem">…</span><button type="button" class="pagination__page" data-page="' + pages + '">' + pages + '</button>';
      pag.innerHTML = html;
    }
  }

  /* ——— Form anggota ——— */
  function initFormAnggota() {
    var form = document.getElementById('formAnggota');
    if (!form) return;

    var skeletonEl = document.getElementById('formAnggotaSkeleton');
    var errorEl = document.getElementById('formAnggotaError');
    var titleEl = document.getElementById('formPageTitle');
    var breadcrumbEl = document.getElementById('formBreadcrumb');
    var metaEl = document.getElementById('formPageMeta');
    var submitBtn = document.getElementById('formAnggotaSubmit');

    var params = new URLSearchParams(window.location.search);
    var editIdRaw = params.get('id');
    var isEditMode = Boolean(editIdRaw && String(editIdRaw).trim() !== '');
    var editId = isEditMode ? Number(editIdRaw) : 0;

    function showFormError(msg) {
      document.documentElement.classList.remove('is-form-loading');
      if (skeletonEl) skeletonEl.hidden = true;
      form.hidden = true;
      if (!errorEl) return;
      errorEl.hidden = false;
      errorEl.innerHTML = '';
      var title = document.createElement('div');
      title.className = 'error-state__title';
      title.textContent = 'Gagal memuat data anggota';
      var p = document.createElement('p');
      p.className = 'error-state__text';
      p.textContent = msg || 'Data anggota tidak ditemukan atau gagal dimuat.';
      var actions = document.createElement('div');
      actions.style.cssText = 'display:flex;gap:0.5rem;justify-content:center;flex-wrap:wrap;';
      var retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'btn btn--primary btn--sm';
      retryBtn.textContent = 'Coba Lagi';
      retryBtn.addEventListener('click', loadEditMember);
      var backLink = document.createElement('a');
      backLink.href = 'anggota.html';
      backLink.className = 'btn btn--ghost btn--sm';
      backLink.textContent = 'Kembali';
      actions.appendChild(retryBtn);
      actions.appendChild(backLink);
      errorEl.appendChild(title);
      errorEl.appendChild(p);
      errorEl.appendChild(actions);
    }

    function fillEditForm(row) {
      document.getElementById('anggotaId').value = row.id;
      document.getElementById('no_anggota').value = row.no_anggota || '';
      document.getElementById('nama').value = row.nama || '';
      document.getElementById('alamat').value = row.alamat || '';
      document.getElementById('no_hp').value = row.no_hp || '';
      document.getElementById('tgl_gabung').value = row.tgl_gabung ? String(row.tgl_gabung).slice(0, 10) : '';
      document.getElementById('status').value = row.status || '';
      if (errorEl) errorEl.hidden = true;
      if (skeletonEl) skeletonEl.hidden = true;
      document.documentElement.classList.remove('is-form-loading');
      form.hidden = false;
    }

    async function loadEditMember() {
      if (!editId || isNaN(editId) || editId <= 0) {
        showFormError('ID anggota tidak valid.');
        return;
      }
      document.documentElement.classList.add('is-form-loading');
      if (errorEl) errorEl.hidden = true;
      if (skeletonEl) skeletonEl.hidden = false;
      form.hidden = true;

      try {
        var row = findAnggota(editId);
        if (!row) {
          var results = await Promise.all([
            db()
              .from('anggota')
              .select('id, no_anggota, nama, alamat, no_hp, tgl_gabung, status')
              .eq('id', editId)
              .maybeSingle(),
            ensureTables(['anggota'], false).catch(function () {
              return [];
            }),
          ]);
          if (results[0].error) throw results[0].error;
          row = results[0].data;
        }
        if (!row) {
          showFormError('Data anggota tidak ditemukan.');
          return;
        }
        fillEditForm(row);
      } catch (err) {
        var msg = (err && err.message) || 'Gagal memuat data anggota.';
        showFormError(msg);
        showToast(msg, 'error');
      }
    }

    if (isEditMode) {
      document.title = 'Edit Anggota — KSP Amanah Digital';
      if (titleEl) titleEl.textContent = 'Edit Anggota';
      if (breadcrumbEl) breadcrumbEl.textContent = 'Edit Anggota';
      if (metaEl) metaEl.textContent = 'Perbarui data anggota koperasi';
      loadEditMember();
    } else {
      document.documentElement.classList.remove('is-form-loading');
      document.title = 'Tambah Anggota — KSP Amanah Digital';
      if (titleEl) titleEl.textContent = 'Tambah Anggota';
      if (breadcrumbEl) breadcrumbEl.textContent = 'Tambah Anggota';
      if (metaEl) metaEl.textContent = 'Lengkapi data anggota koperasi';
      form.reset();
      document.getElementById('anggotaId').value = '';
      if (skeletonEl) skeletonEl.hidden = true;
      if (errorEl) errorEl.hidden = true;
      form.hidden = false;
      ensureTables(['anggota'], false).catch(function () {
        /* daftar anggota opsional untuk cek duplikasi no_anggota */
      });
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!validateAnggotaForm()) return;

      var payload = {
        no_anggota: document.getElementById('no_anggota').value.trim(),
        nama: document.getElementById('nama').value.trim(),
        alamat: document.getElementById('alamat').value.trim(),
        no_hp: document.getElementById('no_hp').value.trim(),
        tgl_gabung: document.getElementById('tgl_gabung').value,
        status: document.getElementById('status').value,
      };
      var idVal = isEditMode ? Number(document.getElementById('anggotaId').value) || editId : 0;
      if (isEditMode && !idVal) {
        showToast('ID anggota untuk pembaruan tidak valid.', 'error');
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.classList.add('is-loading');
      }
      try {
        var result;
        if (isEditMode) {
          result = await db().from('anggota').update(payload).eq('id', idVal);
        } else {
          result = await db().from('anggota').insert(payload);
        }
        if (result.error) throw result.error;
        invalidateCache(['anggota']);
        showToast(isEditMode ? 'Data anggota diperbarui.' : 'Anggota baru ditambahkan.', 'success');
        window.location.href = 'anggota.html';
      } catch (err) {
        showToast((err && err.message) || 'Gagal menyimpan anggota.', 'error');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.classList.remove('is-loading');
        }
      }
    });
  }

  function setFieldError(name, msg) {
    var input = document.getElementById(name);
    var err = document.querySelector('[data-error="' + name + '"]');
    if (input) input.classList.toggle('is-invalid', !!msg);
    if (err) err.textContent = msg || '';
  }

  function validateAnggotaForm() {
    var valid = true;
    var nama = document.getElementById('nama').value.trim();
    var alamat = document.getElementById('alamat').value.trim();
    var no_hp = document.getElementById('no_hp').value.trim();
    var tgl = document.getElementById('tgl_gabung').value;
    var status = document.getElementById('status').value;
    var no_anggota = document.getElementById('no_anggota').value.trim();

    setFieldError('nama', '');
    setFieldError('alamat', '');
    setFieldError('no_hp', '');
    setFieldError('tgl_gabung', '');
    setFieldError('status', '');
    setFieldError('no_anggota', '');

    if (nama.length < 3) {
      setFieldError('nama', 'Nama minimal 3 karakter.');
      valid = false;
    }
    if (alamat.length < 10) {
      setFieldError('alamat', 'Alamat minimal 10 karakter.');
      valid = false;
    }
    if (!/^08\d{8,11}$/.test(no_hp)) {
      setFieldError('no_hp', 'Format: 08 diikuti 8–11 digit (contoh: 081234567890).');
      valid = false;
    }
    if (!tgl) {
      setFieldError('tgl_gabung', 'Tanggal bergabung wajib diisi.');
      valid = false;
    }
    if (!status) {
      setFieldError('status', 'Status wajib dipilih.');
      valid = false;
    }
    if (!no_anggota) {
      setFieldError('no_anggota', 'No. anggota wajib diisi.');
      valid = false;
    } else {
      var currentId = Number(document.getElementById('anggotaId').value) || 0;
      var duplicate = getData('anggota').some(function (a) {
        return a.no_anggota.toLowerCase() === no_anggota.toLowerCase() && a.id !== currentId;
      });
      if (duplicate) {
        setFieldError('no_anggota', 'No. anggota sudah terpakai.');
        valid = false;
      }
    }
    return valid;
  }

  /* ——— Simpanan & Pinjaman tables ——— */
  function renderSimpananTable() {
    var tbody = document.getElementById('simpananTableBody');
    if (!tbody) return;
    var anggota = getData('anggota');
    var filter = (document.getElementById('simpananStatusFilter') || {}).value || '';
    var rows = getData('simpanan').filter(function (s) {
      return !filter || s.status === filter;
    });
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6">Belum ada transaksi simpanan.</td></tr>';
      return;
    }
    tbody.innerHTML = rows
      .slice()
      .sort(function (a, b) {
        return new Date(b.tanggal) - new Date(a.tanggal);
      })
      .map(function (s) {
        var ag = anggota.find(function (a) {
          return a.id === s.id_anggota;
        });
        return (
          '<tr><td>SP-' +
          String(s.id).padStart(4, '0') +
          '</td><td>' +
          (ag?.nama || '—') +
          ' <span class="cell-user__sub">(' +
          (ag?.no_anggota || '') +
          ')</span></td><td>' +
          s.jenis +
          '</td><td style="color:var(--success-ink);font-weight:600">' +
          formatRupiah(s.jumlah) +
          '</td><td>' +
          formatDateId(s.tanggal) +
          '</td><td>' +
          statusCell(s.status || 'Disetujui') +
          '</td></tr>'
        );
      })
      .join('');
  }

  function initSimpananPage() {
    var tbody = document.getElementById('simpananTableBody');
    if (!tbody) return;

    renderSimpananTable();
    fillAktifAnggotaSelect(document.getElementById('simpanan_id_anggota'));
    bindRupiahInput(document.getElementById('simpanan_jumlah'));
    document.getElementById('simpananStatusFilter')?.addEventListener('change', renderSimpananTable);

    document.getElementById('btnTambahSimpanan')?.addEventListener('click', async function () {
      var form = document.getElementById('formSimpanan');
      form?.reset();
      ['simpanan_id_anggota', 'simpanan_jenis', 'simpanan_jumlah', 'simpanan_tanggal'].forEach(function (name) {
        setFieldError(name, '');
      });
      await fillAktifAnggotaSelect(document.getElementById('simpanan_id_anggota'));
      var tgl = document.getElementById('simpanan_tanggal');
      if (tgl) tgl.value = todayISO();
      openFormModal('formModalSimpanan');
    });

    document.getElementById('formModalSimpananCancel')?.addEventListener('click', function () {
      closeFormModal('formModalSimpanan');
    });
    document.getElementById('formModalSimpanan')?.addEventListener('click', function (e) {
      if (e.target.id === 'formModalSimpanan') closeFormModal('formModalSimpanan');
    });

    document.getElementById('formSimpanan')?.addEventListener('submit', async function (e) {
      e.preventDefault();
      var idAnggota = document.getElementById('simpanan_id_anggota').value;
      var jenis = document.getElementById('simpanan_jenis').value;
      var jumlah = parseNominal(document.getElementById('simpanan_jumlah').value);
      var tanggal = document.getElementById('simpanan_tanggal').value;
      var valid = true;

      setFieldError('simpanan_id_anggota', '');
      setFieldError('simpanan_jenis', '');
      setFieldError('simpanan_jumlah', '');
      setFieldError('simpanan_tanggal', '');

      if (!idAnggota) {
        setFieldError('simpanan_id_anggota', 'Anggota wajib dipilih.');
        valid = false;
      }
      if (!jenis) {
        setFieldError('simpanan_jenis', 'Jenis simpanan wajib dipilih.');
        valid = false;
      }
      if (jumlah <= 0) {
        setFieldError('simpanan_jumlah', 'Jumlah harus lebih dari 0.');
        valid = false;
      }
      if (!tanggal) {
        setFieldError('simpanan_tanggal', 'Tanggal wajib diisi.');
        valid = false;
      }
      if (!valid) return;

      showLoading(true);
      try {
        var result = await db().from('simpanan').insert({
          id_anggota: Number(idAnggota),
          jenis: jenis,
          jumlah: jumlah,
          tanggal: tanggal,
          status: 'Disetujui',
        });
        if (result.error) throw result.error;
        invalidateCache(['simpanan']);
        await ensureTables(['simpanan'], true);
        updateNavPengajuanCount();
        closeFormModal('formModalSimpanan');
        renderSimpananTable();
        showToast('Simpanan berhasil dicatat.', 'success');
      } catch (err) {
        showToast(supabaseError(err) || 'Gagal menyimpan simpanan.', 'error');
      } finally {
        showLoading(false);
      }
    });
  }

  function renderPinjamanTable() {
    var tbody = document.getElementById('pinjamanTableBody');
    if (!tbody) return;
    var anggota = getData('anggota');
    var byLoan = groupAngsuranByPinjaman(cache.angsuran);
    var filter = (document.getElementById('pinjamanStatusFilter') || {}).value || '';
    var rows = getData('pinjaman').filter(function (p) {
      return !filter || p.status === filter;
    });
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="9">Belum ada transaksi pinjaman.</td></tr>';
      return;
    }
    tbody.innerHTML = rows
      .map(function (p) {
        var ag = anggota.find(function (a) {
          return a.id === p.id_anggota;
        });
        var hasSchedule = isPinjamanApproved(p);
        var info = byLoan[Number(p.id)];
        var progresHtml = hasSchedule && info ? renderProgressCell(info.lunas, info.total) : '—';
        var aksiHtml = hasSchedule
          ? '<a class="btn btn--outline btn--sm" href="pinjaman-detail.html?id=' + p.id + '">Angsuran</a>'
          : '—';
        return (
          '<tr><td>PJ-' +
          String(p.id).padStart(4, '0') +
          '</td><td>' +
          escapeHtml(ag?.nama || '—') +
          '</td><td>' +
          formatRupiah(p.jumlah_pinjam) +
          '</td><td>' +
          p.tenor +
          ' bln</td><td>' +
          formatDateId(p.tgl_pinjam) +
          '</td><td>' +
          formatRupiah(p.sisa_angsuran) +
          '</td><td>' +
          progresHtml +
          '</td><td>' +
          statusCell(p.status) +
          '</td><td class="no-print">' +
          aksiHtml +
          '</td></tr>'
        );
      })
      .join('');
  }

  async function loadAllAngsuran() {
    try {
      cache.angsuran = await fetchAngsuran();
    } catch (err) {
      showToast(supabaseError(err) || 'Gagal memuat data angsuran.', 'error');
      cache.angsuran = [];
    }
  }

  async function initPinjamanPage() {
    var tbody = document.getElementById('pinjamanTableBody');
    if (!tbody) return;

    function syncPinjamanSisa() {
      var jumlahEl = document.getElementById('pinjaman_jumlah');
      var sisa = document.getElementById('pinjaman_sisa');
      if (!jumlahEl || !sisa) return;
      var n = parseNominal(jumlahEl.value);
      sisa.value = n > 0 ? formatRupiah(n) : '';
    }

    function updatePinjamanAnggotaInfo() {
      var info = document.getElementById('pinjamanAnggotaInfo');
      var warn = document.getElementById('pinjamanAnggotaWarn');
      var id = Number(document.getElementById('pinjaman_id_anggota')?.value);
      if (!info) return;
      if (!id) {
        info.textContent = 'Pilih anggota untuk melihat pinjaman aktif.';
        if (warn) warn.hidden = true;
        return;
      }
      var loans = getData('pinjaman').filter(function (p) {
        return p.id_anggota === id;
      });
      var aktif = loans.filter(isPinjamanAktif);
      var tunggak = loans.filter(function (p) {
        return p.status === 'Menunggak';
      });
      var totalTunggak = tunggak.reduce(function (sum, p) {
        return sum + Number(p.sisa_angsuran || 0);
      }, 0);
      info.textContent = 'Pinjaman aktif: ' + aktif.length + ' · Tunggakan: ' + formatRupiah(totalTunggak);
      if (warn) warn.hidden = tunggak.length === 0;
    }

    await loadAllAngsuran();
    renderPinjamanTable();
    fillAktifAnggotaSelect(document.getElementById('pinjaman_id_anggota'));
    bindRupiahInput(document.getElementById('pinjaman_jumlah'));
    document.getElementById('pinjamanStatusFilter')?.addEventListener('change', renderPinjamanTable);
    document.getElementById('pinjaman_jumlah')?.addEventListener('input', syncPinjamanSisa);
    document.getElementById('pinjaman_id_anggota')?.addEventListener('change', updatePinjamanAnggotaInfo);

    document.getElementById('btnAjukanPinjaman')?.addEventListener('click', async function () {
      var form = document.getElementById('formPinjaman');
      form?.reset();
      ['pinjaman_id_anggota', 'pinjaman_jumlah', 'pinjaman_tenor', 'pinjaman_tgl'].forEach(function (name) {
        setFieldError(name, '');
      });
      var statusEl = document.getElementById('pinjaman_status');
      if (statusEl) statusEl.value = 'Lancar';
      await fillAktifAnggotaSelect(document.getElementById('pinjaman_id_anggota'));
      var tgl = document.getElementById('pinjaman_tgl');
      if (tgl) tgl.value = todayISO();
      syncPinjamanSisa();
      updatePinjamanAnggotaInfo();
      openFormModal('formModalPinjaman');
    });

    document.getElementById('formModalPinjamanCancel')?.addEventListener('click', function () {
      closeFormModal('formModalPinjaman');
    });
    document.getElementById('formModalPinjaman')?.addEventListener('click', function (e) {
      if (e.target.id === 'formModalPinjaman') closeFormModal('formModalPinjaman');
    });

    document.getElementById('formPinjaman')?.addEventListener('submit', async function (e) {
      e.preventDefault();
      var idAnggota = document.getElementById('pinjaman_id_anggota').value;
      var jumlah = parseNominal(document.getElementById('pinjaman_jumlah').value);
      var tenor = Number(document.getElementById('pinjaman_tenor').value);
      var tgl = document.getElementById('pinjaman_tgl').value;
      var valid = true;

      setFieldError('pinjaman_id_anggota', '');
      setFieldError('pinjaman_jumlah', '');
      setFieldError('pinjaman_tenor', '');
      setFieldError('pinjaman_tgl', '');

      if (!idAnggota) {
        setFieldError('pinjaman_id_anggota', 'Anggota wajib dipilih.');
        valid = false;
      }
      if (jumlah <= 0) {
        setFieldError('pinjaman_jumlah', 'Jumlah pinjaman harus lebih dari 0.');
        valid = false;
      }
      if (!tenor || tenor < 1 || tenor > 60) {
        setFieldError('pinjaman_tenor', 'Tenor harus 1–60 bulan.');
        valid = false;
      }
      if (!tgl) {
        setFieldError('pinjaman_tgl', 'Tanggal pinjam wajib diisi.');
        valid = false;
      }
      if (!valid) return;

      showLoading(true);
      try {
        var result = await db().from('pinjaman').insert({
          id_anggota: Number(idAnggota),
          jumlah_pinjam: jumlah,
          tenor: tenor,
          tgl_pinjam: tgl,
          sisa_angsuran: jumlah,
          status: 'Lancar',
        });
        if (result.error) throw result.error;
        invalidateCache(['pinjaman', 'angsuran', 'ringkasanJatuhTempo']);
        await Promise.all([ensureTables(['pinjaman'], true), loadAllAngsuran()]);
        updateNavPengajuanCount();
        closeFormModal('formModalPinjaman');
        renderPinjamanTable();
        showToast('Pinjaman berhasil dicatat. Jadwal angsuran dibuat otomatis.', 'success');
      } catch (err) {
        showToast(supabaseError(err) || 'Gagal mengajukan pinjaman.', 'error');
      } finally {
        showLoading(false);
      }
    });
  }

  /* ——— Pinjaman Detail (Staff) ——— */
  async function initPinjamanDetailPage() {
    var tbody = document.getElementById('pinjamanDetailBody');
    if (!tbody) return;
    var headerEl = document.getElementById('pinjamanDetailHeader');
    var tableWrap = document.getElementById('pinjamanDetailTablePanel');
    var emptyEl = document.getElementById('pinjamanDetailEmpty');

    var params = new URLSearchParams(window.location.search);
    var loanId = Number(params.get('id'));
    var currentRows = [];

    async function loadAndRender() {
      if (!loanId || loanId <= 0) {
        if (headerEl) headerEl.hidden = true;
        if (tableWrap) tableWrap.hidden = true;
        if (emptyEl) {
          emptyEl.hidden = false;
          emptyEl.innerHTML =
            '<div class="empty-state__title">Pinjaman tidak ditemukan</div>' +
            '<p class="empty-state__text">Parameter ID pinjaman tidak valid atau tidak tersedia.</p>' +
            '<a href="pinjaman.html" class="btn btn--primary btn--sm">Kembali ke Daftar Pinjaman</a>';
        }
        return;
      }

      showLoading(true);
      try {
        var resLoan = await db().from('pinjaman').select('*').eq('id', loanId).maybeSingle();
        if (resLoan.error) throw resLoan.error;
        var loan = resLoan.data;
        if (!loan) {
          if (headerEl) headerEl.hidden = true;
          if (tableWrap) tableWrap.hidden = true;
          if (emptyEl) {
            emptyEl.hidden = false;
            emptyEl.innerHTML =
              '<div class="empty-state__title">Pinjaman tidak ditemukan</div>' +
              '<p class="empty-state__text">Data pinjaman dengan ID tersebut tidak ditemukan atau tidak dapat diakses.</p>' +
              '<a href="pinjaman.html" class="btn btn--primary btn--sm">Kembali ke Daftar Pinjaman</a>';
          }
          return;
        }

        var ag = findAnggota(loan.id_anggota);
        if (!ag) {
          var resAg = await db().from('anggota').select('id, nama, no_anggota').eq('id', loan.id_anggota).maybeSingle();
          if (!resAg.error && resAg.data) ag = resAg.data;
        }

        currentRows = await fetchAngsuran({ idPinjaman: loanId, orderBy: 'no_angsuran' });
        var lunasCount = currentRows.filter(function (r) {
          return r.status_bayar === 'Lunas';
        }).length;

        if (headerEl) {
          headerEl.hidden = false;
          headerEl.innerHTML =
            '<div class="detail-panel__top">' +
            '<div class="detail-panel__who">' +
            '<div class="detail-panel__name">' +
            escapeHtml((ag && ag.nama) || (currentRows[0] && currentRows[0].nama_anggota) || '—') +
            '</div>' +
            '<div class="detail-panel__sub">No. Anggota: ' +
            escapeHtml((ag && ag.no_anggota) || (currentRows[0] && currentRows[0].no_anggota) || '—') +
            ' · PJ-' +
            String(loan.id).padStart(4, '0') +
            '</div></div>' +
            '<div>' +
            statusBadge(loan.status) +
            '</div></div>' +
            '<div class="detail-meta-grid">' +
            '<div><div class="detail-meta-item__label">Jumlah Pinjaman</div><div class="detail-meta-item__value">' +
            formatRupiah(loan.jumlah_pinjam) +
            '</div></div>' +
            '<div><div class="detail-meta-item__label">Tenor</div><div class="detail-meta-item__value">' +
            loan.tenor +
            ' bulan</div></div>' +
            '<div><div class="detail-meta-item__label">Tanggal Pinjam</div><div class="detail-meta-item__value">' +
            formatDateId(loan.tgl_pinjam) +
            '</div></div>' +
            '<div><div class="detail-meta-item__label">Sisa Angsuran</div><div class="detail-meta-item__value">' +
            formatRupiah(loan.sisa_angsuran) +
            '</div></div>' +
            '<div><div class="detail-meta-item__label">Progres Pelunasan</div>' +
            (currentRows.length ? renderProgressCell(lunasCount, currentRows.length) : '<div class="detail-meta-item__value">—</div>') +
            '</div></div>';
        }

        if (!currentRows.length) {
          if (tableWrap) tableWrap.hidden = true;
          if (emptyEl) {
            emptyEl.hidden = false;
            emptyEl.innerHTML =
              '<div class="empty-state__title">Belum ada jadwal angsuran</div>' +
              '<p class="empty-state__text">Pinjaman berstatus ' +
              escapeHtml(loan.status || '—') +
              ' belum memiliki jadwal angsuran.</p>' +
              '<a href="pinjaman.html" class="btn btn--ghost btn--sm">Kembali ke Daftar Pinjaman</a>';
          }
          return;
        }

        if (emptyEl) emptyEl.hidden = true;
        if (tableWrap) tableWrap.hidden = false;
        tbody.innerHTML = currentRows
          .map(function (r) {
            var canPay = r.status_bayar !== 'Lunas' && Number(r.sisa_tagihan || 0) > 0;
            return (
              '<tr><td>' +
              r.no_angsuran +
              '</td><td><div>' +
              formatDateId(r.jatuh_tempo) +
              '</div>' +
              (canPay ? dueLabelHtml(r.jatuh_tempo) : '') +
              '</td><td>' +
              formatRupiah(r.jumlah_tagihan) +
              '</td><td>' +
              formatRupiah(r.jumlah_dibayar) +
              '</td><td>' +
              formatRupiah(r.sisa_tagihan) +
              '</td><td>' +
              (r.tgl_bayar ? formatDateId(r.tgl_bayar) : '—') +
              '</td><td>' +
              badgeStatusBayar(r.status_bayar) +
              '</td><td class="no-print">' +
              (canPay
                ? '<button type="button" class="btn btn--primary btn--sm" data-catat-bayar="' + r.id + '">Catat Pembayaran</button>'
                : '—') +
              '</td></tr>'
            );
          })
          .join('');
      } catch (err) {
        if (headerEl) headerEl.hidden = true;
        if (tableWrap) tableWrap.hidden = true;
        if (emptyEl) {
          emptyEl.hidden = false;
          renderErrorState(emptyEl, supabaseError(err) || 'Gagal memuat detail angsuran.', loadAndRender);
        }
        showToast(supabaseError(err) || 'Gagal memuat detail angsuran.', 'error');
      } finally {
        showLoading(false);
      }
    }

    tbody.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-catat-bayar]');
      if (!btn) return;
      var id = Number(btn.getAttribute('data-catat-bayar'));
      var row = currentRows.find(function (r) {
        return Number(r.id) === id;
      });
      if (row) {
        openCatatPembayaranModal(row, async function () {
          await Promise.all([loadAll(), loadAndRender()]);
        });
      }
    });

    await loadAndRender();
  }

  /* ——— Jatuh Tempo (Staff) ——— */
  async function initJatuhTempoPage() {
    var tbody = document.getElementById('jatuhTempoTableBody');
    if (!tbody) return;

    var kpiEl = document.getElementById('jatuhTempoKpi');
    var searchEl = document.getElementById('jtSearch');
    var tabBtns = Array.prototype.slice.call(document.querySelectorAll('[data-jt-tab]'));
    var params = new URLSearchParams(window.location.search);
    var initialTab = params.get('tab');
    var activeTab = initialTab === 'hari-ini' || initialTab === '7-hari' ? initialTab : 'terlambat';
    var searchQuery = '';
    var allUnpaid = [];
    var ringkasan = null;

    function rowsForTab(tab) {
      var today = todayWIB();
      var plus7 = addDays(today, 7);
      return allUnpaid.filter(function (r) {
        if (Number(r.sisa_tagihan || 0) <= 0) return false;
        var jt = String(r.jatuh_tempo || '').slice(0, 10);
        if (tab === 'terlambat') return jt < today;
        if (tab === 'hari-ini') return jt === today;
        if (tab === '7-hari') return jt > today && jt <= plus7;
        return false;
      });
    }

    function renderKpi() {
      if (!kpiEl || !ringkasan) return;
      kpiEl.innerHTML =
        kpiCard('Jatuh Tempo Hari Ini', String(ringkasan.jatuh_tempo_hari_ini || 0) + ' Angsuran', 'Tagihan jatuh tempo hari ini', '', 'gold', 'alert') +
        kpiCard('7 Hari ke Depan', String(ringkasan.jatuh_tempo_7_hari || 0) + ' Angsuran', 'Tidak termasuk hari ini', '', 'info', 'loan') +
        kpiCard('Terlambat', String(ringkasan.terlambat || 0) + ' Angsuran', Number(ringkasan.anggota_terlambat || 0) + ' anggota', 'down', 'red', 'alert') +
        kpiCard('Total Tunggakan', formatRupiah(ringkasan.total_tunggakan || 0), 'Akumulasi angsuran terlambat', 'down', 'red', 'alert', true);
    }

    function updateTabs() {
      var counts = {
        terlambat: rowsForTab('terlambat').length,
        'hari-ini': rowsForTab('hari-ini').length,
        '7-hari': rowsForTab('7-hari').length,
      };
      tabBtns.forEach(function (btn) {
        var t = btn.getAttribute('data-jt-tab');
        var isOn = t === activeTab;
        btn.classList.toggle('is-active', isOn);
        btn.setAttribute('aria-selected', isOn ? 'true' : 'false');
        var countEl = btn.querySelector('.tab-btn__count');
        if (countEl) countEl.textContent = String(counts[t] || 0);
      });
    }

    function renderTable() {
      var q = searchQuery.trim().toLowerCase();
      var rows = rowsForTab(activeTab).filter(function (r) {
        if (!q) return true;
        return (
          String(r.nama_anggota || '').toLowerCase().indexOf(q) !== -1 ||
          String(r.no_anggota || '').toLowerCase().indexOf(q) !== -1
        );
      });
      var emptyMsg = {
        terlambat: 'Tidak ada angsuran terlambat.',
        'hari-ini': 'Tidak ada angsuran jatuh tempo hari ini.',
        '7-hari': 'Tidak ada angsuran jatuh tempo dalam 7 hari ke depan.',
      }[activeTab];

      tbody.innerHTML = rows.length
        ? rows
            .map(function (r) {
              return (
                '<tr><td><div class="cell-user__name">' +
                escapeHtml(r.nama_anggota || '—') +
                '</div><div class="cell-user__sub">' +
                escapeHtml(r.no_anggota || '—') +
                '</div></td><td>Ke-' +
                r.no_angsuran +
                ' dari ' +
                r.tenor +
                '</td><td><div>' +
                formatDateId(r.jatuh_tempo) +
                '</div>' +
                dueLabelHtml(r.jatuh_tempo) +
                '</td><td>' +
                formatRupiah(r.sisa_tagihan) +
                '</td><td>' +
                badgeStatusBayar(r.status_bayar) +
                '</td><td class="no-print"><div class="table-actions">' +
                '<button type="button" class="btn btn--primary btn--sm" data-catat-bayar="' +
                r.id +
                '">Catat Pembayaran</button>' +
                '<a class="btn btn--ghost btn--sm" href="pinjaman-detail.html?id=' +
                r.id_pinjaman +
                '">Lihat Pinjaman</a>' +
                '</div></td></tr>'
              );
            })
            .join('')
        : '<tr><td colspan="6"><div class="empty-state">' + escapeHtml(emptyMsg) + '</div></td></tr>';
    }

    async function loadData() {
      showLoading(true);
      try {
        var res = await Promise.all([
          fetchRingkasanJatuhTempo(),
          fetchAngsuran({ unpaidOnly: true, orderBy: 'jatuh_tempo' }),
        ]);
        ringkasan = res[0];
        allUnpaid = res[1] || [];
        renderKpi();
        updateTabs();
        renderTable();
      } catch (err) {
        renderTableError('jatuhTempoTableBody', 6, supabaseError(err) || 'Gagal memuat jadwal jatuh tempo.', loadData);
        showToast(supabaseError(err) || 'Gagal memuat jadwal jatuh tempo.', 'error');
      } finally {
        showLoading(false);
      }
    }

    tabBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        activeTab = btn.getAttribute('data-jt-tab') || 'terlambat';
        updateTabs();
        renderTable();
      });
    });

    searchEl?.addEventListener(
      'input',
      debounce(function (e) {
        searchQuery = e.target.value || '';
        renderTable();
      }, 200)
    );

    tbody.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-catat-bayar]');
      if (!btn) return;
      var id = Number(btn.getAttribute('data-catat-bayar'));
      var row = allUnpaid.find(function (r) {
        return Number(r.id) === id;
      });
      if (row) {
        openCatatPembayaranModal(row, async function () {
          await Promise.all([loadAll(), loadData()]);
        });
      }
    });

    await loadData();
  }

  var myAnggotaRecord = null;
  var myAngsuranRows = [];

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function loadMyAnggota() {
    var uid = window.kspUserId;
    if (!uid) return null;
    var result = await db().from('anggota').select('*').eq('user_id', uid).maybeSingle();
    if (result.error) throw result.error;
    return result.data || null;
  }

  function renderAnggotaPortalView() {
    var kpi = document.getElementById('anggotaPortalKpi');
    if (!kpi) return;
    var mine = myAnggotaRecord;
    var card = document.getElementById('anggotaProfilCard');
    var meta = document.getElementById('anggotaPortalMeta');

    if (!mine) {
      if (card) card.innerHTML = '<p class="page-head__meta">Data keanggotaan Anda belum dihubungkan. Hubungi pengurus.</p>';
      if (meta) meta.textContent = 'Data keanggotaan belum dihubungkan';
      kpi.innerHTML = '';
      var tagihanEmpty = document.getElementById('anggotaTagihanTerdekat');
      if (tagihanEmpty) tagihanEmpty.innerHTML = '';
      var bannerEl = document.getElementById('anggotaLengkapiBanner');
      if (bannerEl) bannerEl.innerHTML = '';
      return;
    }

    var banner = document.getElementById('anggotaLengkapiBanner');
    if (banner) {
      var perluLengkapi = !mine.alamat || !String(mine.alamat).trim() || !mine.no_hp || !String(mine.no_hp).trim();
      banner.innerHTML = perluLengkapi
        ? '<div class="glass-panel lengkapi-banner"><div><div class="lengkapi-banner__title">Lengkapi profil Anda</div>' +
          '<div class="lengkapi-banner__text">Alamat domisili dan nomor handphone belum diisi. Lengkapi data diri agar pengurus dapat menghubungi Anda.</div></div>' +
          '<a href="anggota-profil.html" class="btn btn--primary btn--sm">Lengkapi Profil</a></div>'
        : '';
    }

    if (meta) meta.textContent = mine.nama + ' · ' + mine.no_anggota;
    if (card) {
      card.innerHTML =
        '<h2 class="chart-panel__title" style="margin-bottom: 0.85rem;">Profil Anggota</h2>' +
        '<div class="profile-card__grid">' +
        profileField('No. anggota', mine.no_anggota) +
        profileField('Nama', mine.nama) +
        profileField('Alamat', mine.alamat) +
        profileField('No. HP', mine.no_hp) +
        profileField('Tanggal gabung', formatDateId(mine.tgl_gabung)) +
        '<div class="profile-card__item"><div class="profile-card__label">Status keanggotaan</div><div class="profile-card__value">' +
        statusBadge(mine.status) +
        '</div></div></div>';
    }

    var simpanan = getData('simpanan').filter(function (s) {
      return s.id_anggota === mine.id;
    });
    var pinjaman = getData('pinjaman').filter(function (p) {
      return p.id_anggota === mine.id;
    });
    var approvedSim = simpanan.filter(isSimpananCounted);
    var sumJenis = function (jenis) {
      return approvedSim.reduce(function (s, x) {
        return x.jenis === jenis ? s + Number(x.jumlah || 0) : s;
      }, 0);
    };
    var totalSimpan = approvedSim.reduce(function (s, x) {
      return s + Number(x.jumlah || 0);
    }, 0);
    var aktif = pinjaman.filter(isPinjamanAktif);
    var sisaAktif = aktif.reduce(function (s, p) {
      return s + Number(p.sisa_angsuran || 0);
    }, 0);
    var pendingSim = simpanan.filter(function (s) {
      return s.status === 'Menunggu';
    }).length;
    var pendingPin = pinjaman.filter(function (p) {
      return p.status === 'Diajukan';
    }).length;

    kpi.innerHTML =
      kpiCard(
        'Total Simpanan',
        formatRupiah(totalSimpan),
        'Pokok ' + formatRupiah(sumJenis('Pokok')) + ' · Wajib ' + formatRupiah(sumJenis('Wajib')) + ' · Sukarela ' + formatRupiah(sumJenis('Sukarela')),
        '',
        'green',
        'wallet'
      ) +
      kpiCard('Pinjaman aktif', String(aktif.length), 'Sisa angsuran ' + formatRupiah(sisaAktif), '', 'gold', 'loan') +
      kpiCard('Pengajuan menunggu', String(pendingSim + pendingPin), pendingSim + ' simpanan · ' + pendingPin + ' pinjaman', '', 'info', 'alert');

    var sb = document.getElementById('anggotaPortalSimpanan');
    if (sb) {
      sb.innerHTML = simpanan.length
        ? simpanan
            .slice()
            .sort(function (a, b) {
              return new Date(b.tanggal) - new Date(a.tanggal);
            })
            .map(function (s) {
              return (
                '<tr><td>' +
                formatDateId(s.tanggal) +
                '</td><td>' +
                escapeHtml(s.jenis) +
                '</td><td>' +
                formatRupiah(s.jumlah) +
                '</td><td>' +
                statusCell(s.status || 'Disetujui') +
                '</td></tr>'
              );
            })
            .join('')
        : '<tr><td colspan="4">Belum ada simpanan.</td></tr>';
    }
    var pb = document.getElementById('anggotaPortalPinjaman');
    var byLoan = groupAngsuranByPinjaman(myAngsuranRows);
    var tagihanEl = document.getElementById('anggotaTagihanTerdekat');
    if (tagihanEl) {
      var unpaid = myAngsuranRows
        .filter(function (r) {
          return Number(r.sisa_tagihan || 0) > 0;
        })
        .sort(function (a, b) {
          return String(a.jatuh_tempo || '').localeCompare(String(b.jatuh_tempo || '')) || Number(a.no_angsuran || 0) - Number(b.no_angsuran || 0);
        });
      var nextBill = unpaid[0] || null;
      if (nextBill) {
        tagihanEl.innerHTML =
          '<article class="glass-panel detail-panel">' +
          '<div class="detail-panel__top">' +
          '<div class="detail-panel__who"><div class="detail-panel__name">Tagihan Terdekat</div>' +
          '<div class="detail-panel__sub">PJ-' +
          String(nextBill.id_pinjaman).padStart(4, '0') +
          ' · Angsuran ke-' +
          nextBill.no_angsuran +
          ' dari ' +
          nextBill.tenor +
          '</div></div>' +
          '<div>' +
          badgeStatusBayar(nextBill.status_bayar) +
          '</div></div>' +
          '<div class="detail-meta-grid">' +
          '<div><div class="detail-meta-item__label">Nominal Tagihan</div><div class="detail-meta-item__value">' +
          formatRupiah(nextBill.sisa_tagihan) +
          '</div></div>' +
          '<div><div class="detail-meta-item__label">Jatuh Tempo</div><div class="detail-meta-item__value">' +
          formatDateId(nextBill.jatuh_tempo) +
          '</div></div>' +
          '<div><div class="detail-meta-item__label">Keterangan</div><div>' +
          dueLabelHtml(nextBill.jatuh_tempo) +
          '</div></div></div></article>';
      } else {
        tagihanEl.innerHTML =
          '<article class="glass-panel detail-panel">' +
          '<div class="detail-panel__name" style="font-size:1rem;">Tagihan Terdekat</div>' +
          '<p class="detail-panel__sub" style="margin-top:0.25rem;">Tidak ada tagihan.</p>' +
          '</article>';
      }
    }

    if (pb) {
      pb.innerHTML = pinjaman.length
        ? pinjaman
            .slice()
            .sort(function (a, b) {
              return new Date(b.tgl_pinjam) - new Date(a.tgl_pinjam);
            })
            .map(function (p) {
              var hasSchedule = isPinjamanApproved(p);
              var info = byLoan[Number(p.id)];
              var progresHtml = hasSchedule && info ? renderProgressCell(info.lunas, info.total) : '—';
              var aksiHtml = hasSchedule && info
                ? '<button type="button" class="btn btn--outline btn--sm" data-lihat-angsuran="' + p.id + '">Lihat Angsuran</button>'
                : '—';
              return (
                '<tr><td>' +
                formatDateId(p.tgl_pinjam) +
                '</td><td>' +
                formatRupiah(p.jumlah_pinjam) +
                '</td><td>' +
                p.tenor +
                ' bln</td><td>' +
                formatRupiah(p.sisa_angsuran) +
                '</td><td>' +
                progresHtml +
                '</td><td>' +
                statusCell(p.status) +
                '</td><td class="no-print">' +
                aksiHtml +
                '</td></tr>'
              );
            })
            .join('')
        : '<tr><td colspan="7">Belum ada pinjaman.</td></tr>';
    }
  }

  function profileField(label, value) {
    return (
      '<div class="profile-card__item"><div class="profile-card__label">' +
      escapeHtml(label) +
      '</div><div class="profile-card__value">' +
      escapeHtml(value || '—') +
      '</div></div>'
    );
  }

  function initAnggotaPortal() {
    var kpi = document.getElementById('anggotaPortalKpi');
    if (!kpi) return;

    bindRupiahInput(document.getElementById('ags_simpanan_jumlah'));
    bindRupiahInput(document.getElementById('ags_pinjaman_jumlah'));

    document.getElementById('btnAjukanSimpananAnggota')?.addEventListener('click', function () {
      if (!myAnggotaRecord) {
        showToast('Akun belum terhubung ke data anggota. Hubungi pengurus.', 'error');
        return;
      }
      var form = document.getElementById('formSimpananAnggota');
      form?.reset();
      ['ags_simpanan_jenis', 'ags_simpanan_jumlah', 'ags_simpanan_tanggal'].forEach(function (name) {
        setFieldError(name, '');
      });
      var tgl = document.getElementById('ags_simpanan_tanggal');
      if (tgl) tgl.value = todayISO();
      openFormModal('formModalSimpananAnggota');
    });
    document.getElementById('formModalSimpananAnggotaCancel')?.addEventListener('click', function () {
      closeFormModal('formModalSimpananAnggota');
    });
    document.getElementById('formModalSimpananAnggota')?.addEventListener('click', function (e) {
      if (e.target.id === 'formModalSimpananAnggota') closeFormModal('formModalSimpananAnggota');
    });

    document.getElementById('btnAjukanPinjamanAnggota')?.addEventListener('click', function () {
      if (!myAnggotaRecord) {
        showToast('Akun belum terhubung ke data anggota. Hubungi pengurus.', 'error');
        return;
      }
      var form = document.getElementById('formPinjamanAnggota');
      form?.reset();
      ['ags_pinjaman_jumlah', 'ags_pinjaman_tenor', 'ags_pinjaman_tgl'].forEach(function (name) {
        setFieldError(name, '');
      });
      var tgl = document.getElementById('ags_pinjaman_tgl');
      if (tgl) tgl.value = todayISO();
      openFormModal('formModalPinjamanAnggota');
    });
    document.getElementById('formModalPinjamanAnggotaCancel')?.addEventListener('click', function () {
      closeFormModal('formModalPinjamanAnggota');
    });
    document.getElementById('formModalPinjamanAnggota')?.addEventListener('click', function (e) {
      if (e.target.id === 'formModalPinjamanAnggota') closeFormModal('formModalPinjamanAnggota');
    });

    document.getElementById('formSimpananAnggota')?.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!myAnggotaRecord) {
        showToast('Akun belum terhubung ke data anggota. Hubungi pengurus.', 'error');
        return;
      }
      var jenis = document.getElementById('ags_simpanan_jenis').value;
      var jumlah = parseNominal(document.getElementById('ags_simpanan_jumlah').value);
      var tanggal = document.getElementById('ags_simpanan_tanggal').value;
      var valid = true;
      setFieldError('ags_simpanan_jenis', '');
      setFieldError('ags_simpanan_jumlah', '');
      setFieldError('ags_simpanan_tanggal', '');
      if (!jenis) {
        setFieldError('ags_simpanan_jenis', 'Jenis simpanan wajib dipilih.');
        valid = false;
      }
      if (jumlah <= 0) {
        setFieldError('ags_simpanan_jumlah', 'Jumlah harus lebih dari 0.');
        valid = false;
      }
      if (!tanggal) {
        setFieldError('ags_simpanan_tanggal', 'Tanggal wajib diisi.');
        valid = false;
      }
      if (!valid) return;
      showLoading(true);
      try {
        var result = await db().from('simpanan').insert({
          id_anggota: myAnggotaRecord.id,
          jenis: jenis,
          jumlah: jumlah,
          tanggal: tanggal,
          status: 'Menunggu',
        });
        if (result.error) throw result.error;
        await loadAll();
        closeFormModal('formModalSimpananAnggota');
        renderAnggotaPortalView();
        showToast('Pengajuan simpanan terkirim. Menunggu persetujuan pengurus.', 'success');
      } catch (err) {
        showToast(supabaseError(err), 'error');
      } finally {
        showLoading(false);
      }
    });

    document.getElementById('formPinjamanAnggota')?.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!myAnggotaRecord) {
        showToast('Akun belum terhubung ke data anggota. Hubungi pengurus.', 'error');
        return;
      }
      var jumlah = parseNominal(document.getElementById('ags_pinjaman_jumlah').value);
      var tenor = Number(document.getElementById('ags_pinjaman_tenor').value);
      var tgl = document.getElementById('ags_pinjaman_tgl').value;
      var valid = true;
      setFieldError('ags_pinjaman_jumlah', '');
      setFieldError('ags_pinjaman_tenor', '');
      setFieldError('ags_pinjaman_tgl', '');
      if (jumlah <= 0) {
        setFieldError('ags_pinjaman_jumlah', 'Jumlah harus lebih dari 0.');
        valid = false;
      }
      if (!tenor || tenor < 1 || tenor > 60) {
        setFieldError('ags_pinjaman_tenor', 'Tenor harus 1–60 bulan.');
        valid = false;
      }
      if (!tgl) {
        setFieldError('ags_pinjaman_tgl', 'Tanggal pinjam wajib diisi.');
        valid = false;
      }
      if (!valid) return;
      showLoading(true);
      try {
        var result = await db().from('pinjaman').insert({
          id_anggota: myAnggotaRecord.id,
          jumlah_pinjam: jumlah,
          tenor: tenor,
          tgl_pinjam: tgl,
          sisa_angsuran: jumlah,
          status: 'Diajukan',
        });
        if (result.error) throw result.error;
        await loadAll();
        closeFormModal('formModalPinjamanAnggota');
        renderAnggotaPortalView();
        showToast('Pengajuan pinjaman terkirim. Menunggu persetujuan pengurus.', 'success');
      } catch (err) {
        showToast(supabaseError(err), 'error');
      } finally {
        showLoading(false);
      }
    });

    function openAnggotaAngsuranModal(loanId) {
      var modal = document.getElementById('modalAngsuranAnggota');
      var body = document.getElementById('anggotaAngsuranModalBody');
      var title = document.getElementById('modalAngsuranAnggotaTitle');
      var sub = document.getElementById('anggotaAngsuranModalSub');
      if (!modal || !body) return;
      var loan = getData('pinjaman').find(function (p) {
        return Number(p.id) === Number(loanId);
      });
      var rows = myAngsuranRows
        .filter(function (r) {
          return Number(r.id_pinjaman) === Number(loanId);
        })
        .sort(function (a, b) {
          return Number(a.no_angsuran || 0) - Number(b.no_angsuran || 0);
        });
      if (title) title.textContent = 'Jadwal Angsuran · PJ-' + String(loanId).padStart(4, '0');
      if (sub && loan) {
        sub.textContent =
          'Plafon ' +
          formatRupiah(loan.jumlah_pinjam) +
          ' · Tenor ' +
          loan.tenor +
          ' bln · Sisa ' +
          formatRupiah(loan.sisa_angsuran);
      }
      body.innerHTML = rows.length
        ? rows
            .map(function (r) {
              return (
                '<tr><td>' +
                r.no_angsuran +
                '</td><td><div>' +
                formatDateId(r.jatuh_tempo) +
                '</div>' +
                (Number(r.sisa_tagihan || 0) > 0 ? dueLabelHtml(r.jatuh_tempo) : '') +
                '</td><td>' +
                formatRupiah(r.jumlah_tagihan) +
                '</td><td>' +
                formatRupiah(r.jumlah_dibayar) +
                '</td><td>' +
                formatRupiah(r.sisa_tagihan) +
                '</td><td>' +
                (r.tgl_bayar ? formatDateId(r.tgl_bayar) : '—') +
                '</td><td>' +
                badgeStatusBayar(r.status_bayar) +
                '</td></tr>'
              );
            })
            .join('')
        : '<tr><td colspan="7">Jadwal angsuran belum tersedia.</td></tr>';
      openFormModal('modalAngsuranAnggota');
    }

    document.getElementById('anggotaPortalPinjaman')?.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-lihat-angsuran]');
      if (!btn) return;
      openAnggotaAngsuranModal(Number(btn.getAttribute('data-lihat-angsuran')));
    });

    document.getElementById('modalAngsuranAnggotaClose')?.addEventListener('click', function () {
      closeFormModal('modalAngsuranAnggota');
    });
    document.getElementById('modalAngsuranAnggota')?.addEventListener('click', function (e) {
      if (e.target.id === 'modalAngsuranAnggota') closeFormModal('modalAngsuranAnggota');
    });

    loadMyAnggota()
      .then(async function (row) {
        myAnggotaRecord = row;
        if (row) {
          myAngsuranRows = await fetchAngsuran({ idAnggota: row.id, orderBy: 'jatuh_tempo' });
        } else {
          myAngsuranRows = [];
        }
        renderAnggotaPortalView();
      })
      .catch(function (err) {
        showToast(supabaseError(err), 'error');
        renderAnggotaPortalView();
      });
  }

  function renderPengajuanTables() {
    var simBody = document.getElementById('pengajuanSimpananBody');
    var pinBody = document.getElementById('pengajuanPinjamanBody');
    if (!simBody && !pinBody) return;
    var anggota = getData('anggota');
    function findAg(id) {
      return anggota.find(function (a) {
        return a.id === id;
      });
    }
    if (simBody) {
      var simRows = getData('simpanan').filter(function (s) {
        return s.status === 'Menunggu';
      });
      simBody.innerHTML = simRows.length
        ? simRows
            .map(function (s) {
              var ag = findAg(s.id_anggota);
              return (
                '<tr><td>' +
                escapeHtml(ag && ag.nama ? ag.nama : '—') +
                '</td><td>' +
                escapeHtml(ag && ag.no_anggota ? ag.no_anggota : '—') +
                '</td><td>' +
                escapeHtml(s.jenis) +
                '</td><td>' +
                formatRupiah(s.jumlah) +
                '</td><td>' +
                formatDateId(s.tanggal) +
                '</td><td><div class="table-actions">' +
                '<button type="button" class="btn btn--primary btn--sm" data-approve-simpanan="' +
                s.id +
                '">Setujui</button>' +
                '<button type="button" class="btn btn--danger btn--sm" data-reject-simpanan="' +
                s.id +
                '">Tolak</button></div></td></tr>'
              );
            })
            .join('')
        : '<tr><td colspan="6">Tidak ada pengajuan simpanan.</td></tr>';
    }
    if (pinBody) {
      var pinRows = getData('pinjaman').filter(function (p) {
        return p.status === 'Diajukan';
      });
      pinBody.innerHTML = pinRows.length
        ? pinRows
            .map(function (p) {
              var ag = findAg(p.id_anggota);
              return (
                '<tr><td>' +
                escapeHtml(ag && ag.nama ? ag.nama : '—') +
                '</td><td>' +
                escapeHtml(ag && ag.no_anggota ? ag.no_anggota : '—') +
                '</td><td>' +
                formatRupiah(p.jumlah_pinjam) +
                '</td><td>' +
                p.tenor +
                ' bln</td><td>' +
                formatDateId(p.tgl_pinjam) +
                '</td><td><div class="table-actions">' +
                '<button type="button" class="btn btn--primary btn--sm" data-approve-pinjaman="' +
                p.id +
                '">Setujui</button>' +
                '<button type="button" class="btn btn--danger btn--sm" data-reject-pinjaman="' +
                p.id +
                '">Tolak</button></div></td></tr>'
              );
            })
            .join('')
        : '<tr><td colspan="6">Tidak ada pengajuan pinjaman.</td></tr>';
    }
  }

  function initPengajuanPage() {
    var rootSim = document.getElementById('pengajuanSimpananBody');
    var rootPin = document.getElementById('pengajuanPinjamanBody');
    if (!rootSim && !rootPin) return;
    renderPengajuanTables();

    async function decide(table, id, status, label) {
      var ok = await openConfirm('Konfirmasi ' + label, 'Ubah status menjadi ' + status + '?', 'Ya, Lanjutkan');
      if (!ok) return;
      showLoading(true);
      try {
        await updateById(table, id, { status: status });
        invalidateCache([table, 'angsuran', 'ringkasanJatuhTempo']);
        await ensureTables([table], true);
        updateNavPengajuanCount();
        renderPengajuanTables();
        showToast('Pengajuan berhasil di' + label.toLowerCase() + '.', 'success');
      } catch (err) {
        showToast(supabaseError(err), 'error');
      } finally {
        showLoading(false);
      }
    }

    document.addEventListener('click', function (e) {
      var approveS = e.target.closest('[data-approve-simpanan]');
      var rejectS = e.target.closest('[data-reject-simpanan]');
      var approveP = e.target.closest('[data-approve-pinjaman]');
      var rejectP = e.target.closest('[data-reject-pinjaman]');
      if (approveS) decide('simpanan', Number(approveS.getAttribute('data-approve-simpanan')), 'Disetujui', 'Setujui');
      else if (rejectS) decide('simpanan', Number(rejectS.getAttribute('data-reject-simpanan')), 'Ditolak', 'Tolak');
      else if (approveP) decide('pinjaman', Number(approveP.getAttribute('data-approve-pinjaman')), 'Lancar', 'Setujui');
      else if (rejectP) decide('pinjaman', Number(rejectP.getAttribute('data-reject-pinjaman')), 'Ditolak', 'Tolak');
    });
  }

  var resolveReady;
  var readyPromise = new Promise(function (resolve) {
    resolveReady = resolve;
  });

  function showPageSkeletons(page) {
    if (page === 'dashboard' || page === 'ketua') {
      renderKpiSkeleton('dashboardKpi', 4);
      renderKpiSkeleton('dashboardJatuhTempo', 2);
      renderKpiSkeleton('ketuaJatuhTempoKpi', 4);
      renderTableSkeleton('dashboardRecentTx', 6, 4);
      renderTableSkeleton('ketuaTerlambatBody', 8, 3);
    } else if (page === 'anggota') {
      renderKpiSkeleton('anggotaKpi', 3);
      renderTableSkeleton('anggotaTableBody', 7, 5);
    } else if (page === 'simpanan') {
      renderTableSkeleton('simpananTableBody', 6, 5);
    } else if (page === 'pinjaman') {
      renderTableSkeleton('pinjamanTableBody', 9, 5);
    } else if (page === 'jatuh-tempo') {
      renderKpiSkeleton('jatuhTempoKpi', 4);
      renderTableSkeleton('jatuhTempoTableBody', 6, 5);
    } else if (page === 'pengajuan') {
      renderTableSkeleton('pengajuanSimpananBody', 6, 3);
      renderTableSkeleton('pengajuanPinjamanBody', 6, 3);
    }
  }

  function showPageLoadError(page, err) {
    var msg = supabaseError(err) || 'Gagal memuat data dari database.';
    var retry = function () {
      window.location.reload();
    };
    if (page === 'dashboard' || page === 'ketua') {
      renderTableError('dashboardRecentTx', 6, msg, retry);
    } else if (page === 'anggota') {
      renderTableError('anggotaTableBody', 7, msg, retry);
    } else if (page === 'simpanan') {
      renderTableError('simpananTableBody', 6, msg, retry);
    } else if (page === 'pinjaman') {
      renderTableError('pinjamanTableBody', 9, msg, retry);
    } else if (page === 'pengajuan') {
      renderTableError('pengajuanSimpananBody', 6, msg, retry);
      renderTableError('pengajuanPinjamanBody', 6, msg, retry);
    }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    try {
      if (window.kspAuthReady) await window.kspAuthReady;
    } catch (e) {
      resolveReady();
      return;
    }
    if (!db()) {
      resolveReady();
      return;
    }
    initLayout();
    if (typeof window.initNotifikasi === 'function' && window.kspProfile && window.kspUserId) {
      window.initNotifikasi({ userId: window.kspUserId, role: window.kspProfile.role });
    }
    var page = document.body.dataset.page || '';
    var needsRefreshStatus =
      page === 'dashboard' || page === 'pinjaman' || page === 'pinjaman-detail' || page === 'jatuh-tempo' || page === 'ketua';

    var hasDataCache =
      (page === 'dashboard' && getCachedSlice('anggota') && getCachedSlice('simpanan') && getCachedSlice('pinjaman')) ||
      (page === 'anggota' && getCachedSlice('anggota')) ||
      (page === 'simpanan' && getCachedSlice('anggota') && getCachedSlice('simpanan')) ||
      (page === 'pinjaman' && getCachedSlice('anggota') && getCachedSlice('pinjaman')) ||
      (page === 'pengajuan' && getCachedSlice('anggota') && getCachedSlice('simpanan') && getCachedSlice('pinjaman'));

    if (!hasDataCache) {
      showPageSkeletons(page);
    }

    var refreshPromise = needsRefreshStatus ? refreshStatusPinjamanQuiet() : Promise.resolve(0);

    try {
      if (page === 'dashboard' || page === 'ketua' || page === 'pengajuan' || page === 'anggota-dashboard') {
        await ensureTables(['anggota', 'simpanan', 'pinjaman'], false);
      } else if (page === 'anggota') {
        if (document.getElementById('formAnggota')) {
          var agHit = getCachedSlice('anggota');
          if (agHit) cache.anggota = agHit.data;
        } else {
          await ensureTables(['anggota'], false);
        }
      } else if (page === 'simpanan') {
        await ensureTables(['anggota', 'simpanan'], false);
      } else if (page === 'pinjaman') {
        await ensureTables(['anggota', 'pinjaman'], false);
      } else if (page === 'anggota-rekening') {
        await ensureTables(['simpanan', 'pinjaman'], false);
      }
    } catch (e) {
      showToast((e && e.message) || 'Gagal memuat data dari database.', 'error');
      showPageLoadError(page, e);
      resolveReady();
      return;
    }

    await syncNavBadgesLightweight();
    await initDashboard();
    initAnggotaPage();
    initFormAnggota();
    initSimpananPage();
    await initPinjamanPage();
    await initPinjamanDetailPage();
    await initJatuhTempoPage();
    initPengajuanPage();
    initAnggotaPortal();
    resolveReady();

    if (needsRefreshStatus) {
      refreshPromise.then(async function (changed) {
        if (changed > 0) {
          invalidateCache(['pinjaman', 'angsuran', 'ringkasanJatuhTempo']);
          if (page === 'dashboard' || page === 'ketua') {
            await ensureTables(['pinjaman'], true);
            await initDashboard();
          } else if (page === 'pinjaman') {
            await Promise.all([ensureTables(['pinjaman'], true), loadAllAngsuran()]);
            renderPinjamanTable();
          }
        }
      });
    }
  });

  window.KSP = {
    ready: readyPromise,
    getData,
    loadAll,
    ensureTables,
    invalidateCache,
    debounce,
    renderKpiSkeleton,
    renderTableSkeleton,
    renderTableError,
    loadMyAnggota,
    formatRupiah,
    formatDateId,
    formatTanggal: formatDateId,
    formatLocalDate,
    localDateKey,
    todayWIB,
    addDays,
    selisihHari,
    labelJatuhTempo,
    dueLabelHtml,
    badgeStatusBayar,
    refreshStatusPinjamanQuiet,
    fetchRingkasanJatuhTempo,
    fetchAngsuran,
    openCatatPembayaranModal,
    renderProgressCell,
    groupAngsuranByPinjaman,
    initials,
    escapeHtml,
    showToast,
    openConfirm,
    updateNavAnggotaCount,
    updateNavPengajuanCount,
  };
})();
