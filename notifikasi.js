/**
 * Modul Notifikasi In-App (ikon lonceng + panel dropdown) — KSP Amanah Digital.
 * Tidak mengubah RLS/auth/trigger; hanya membaca notifikasi, menghitung pengingat,
 * dan memperbarui kolom `dibaca` pada tabel `notifikasi`.
 */
(function () {
  'use strict';

  var SAFE_LINK_RE = /^[a-z0-9-]+(\.html)?(#[a-z0-9-]*)?$/;
  var POLL_MS = 60000;

  var ICON_SVG = {
    pengajuan:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
    pembayaran:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
    pinjaman:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/></svg>',
    simpanan:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/></svg>',
    terlambat:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
    info:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  };

  var state = {
    initialized: false,
    userId: null,
    role: null,
    open: false,
    loading: false,
    error: '',
    stored: [],
    reminders: [],
    pollTimer: null,
  };

  function db() {
    return window.kspClient;
  }

  function todayWIB() {
    if (window.KSP && typeof window.KSP.todayWIB === 'function') {
      return window.KSP.todayWIB();
    }
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  }

  function addDays(dateStr, n) {
    if (window.KSP && typeof window.KSP.addDays === 'function') {
      return window.KSP.addDays(dateStr, n);
    }
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').slice(0, 10));
    if (!m) return '';
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(n || 0));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function selisihHari(dateStr) {
    if (window.KSP && typeof window.KSP.selisihHari === 'function') {
      return window.KSP.selisihHari(dateStr);
    }
    var m1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').slice(0, 10));
    var m2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayWIB());
    if (!m1 || !m2) return 0;
    var a = new Date(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
    var b = new Date(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
    return Math.round((a.getTime() - b.getTime()) / 86400000);
  }

  function formatRupiah(n) {
    if (window.KSP && typeof window.KSP.formatRupiah === 'function') {
      return window.KSP.formatRupiah(n);
    }
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(n || 0);
  }

  function formatTanggal(iso) {
    if (window.KSP && typeof window.KSP.formatTanggal === 'function') {
      return window.KSP.formatTanggal(iso);
    }
    return String(iso || '—');
  }

  function wibDateKey(dateObj) {
    return dateObj.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  }

  function formatWaktuRelatifWIB(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diffSec < 0) diffSec = 0;
    if (diffSec < 60) return 'baru saja';
    if (diffSec < 3600) return Math.floor(diffSec / 60) + ' menit lalu';

    var today = todayWIB();
    var itemDay = wibDateKey(d);
    if (itemDay === today) {
      return Math.floor(diffSec / 3600) + ' jam lalu';
    }
    if (itemDay === addDays(today, -1)) {
      return 'kemarin';
    }
    return formatTanggal(itemDay);
  }

  function isSafeLink(link) {
    return typeof link === 'string' && SAFE_LINK_RE.test(link.trim());
  }

  function navigateIfSafe(link) {
    if (!isSafeLink(link)) return;
    window.location.href = link.trim();
  }

  function mountBellUi() {
    if (document.getElementById('notifWrap')) return true;
    var actions = document.querySelector('.header__actions');
    if (!actions) return false;

    var wrap = document.createElement('div');
    wrap.className = 'notif-wrap no-print';
    wrap.id = 'notifWrap';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'notif-btn';
    btn.id = 'notifBtn';
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', 'notifPanel');
    btn.setAttribute('aria-label', 'Notifikasi');
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
      '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>' +
      '<path d="M13.73 21a2 2 0 0 1-3.46 0"/>' +
      '</svg>';

    var badge = document.createElement('span');
    badge.className = 'notif-badge';
    badge.id = 'notifBadge';
    badge.hidden = true;
    btn.appendChild(badge);

    var panel = document.createElement('div');
    panel.className = 'notif-panel';
    panel.id = 'notifPanel';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', 'Daftar notifikasi');
    panel.hidden = true;

    var head = document.createElement('div');
    head.className = 'notif-panel__head';

    var title = document.createElement('span');
    title.className = 'notif-panel__title';
    title.textContent = 'Notifikasi';

    var markAll = document.createElement('button');
    markAll.type = 'button';
    markAll.className = 'notif-panel__mark-all';
    markAll.id = 'notifMarkAllBtn';
    markAll.textContent = 'Tandai semua dibaca';

    head.appendChild(title);
    head.appendChild(markAll);

    var body = document.createElement('div');
    body.className = 'notif-panel__body';
    body.id = 'notifPanelBody';

    panel.appendChild(head);
    panel.appendChild(body);
    wrap.appendChild(btn);
    wrap.appendChild(panel);

    var userChip = actions.querySelector('.user-chip');
    if (userChip) {
      actions.insertBefore(wrap, userChip);
    } else {
      actions.appendChild(wrap);
    }

    btn.addEventListener('click', function () {
      if (state.open) {
        closePanel(false);
      } else {
        openPanel();
      }
    });

    markAll.addEventListener('click', markAllRead);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.open) {
        closePanel(true);
      }
    });

    document.addEventListener('click', function (e) {
      if (!state.open) return;
      if (!wrap.contains(e.target)) {
        closePanel(false);
      }
    });

    return true;
  }

  function openPanel() {
    var btn = document.getElementById('notifBtn');
    var panel = document.getElementById('notifPanel');
    if (!btn || !panel) return;
    state.open = true;
    panel.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    renderPanel();
    loadNotifications();
  }

  function closePanel(returnFocus) {
    var btn = document.getElementById('notifBtn');
    var panel = document.getElementById('notifPanel');
    if (!btn || !panel) return;
    state.open = false;
    panel.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    if (returnFocus) btn.focus();
  }

  function updateBadge() {
    var badge = document.getElementById('notifBadge');
    var btn = document.getElementById('notifBtn');
    var markAll = document.getElementById('notifMarkAllBtn');
    if (!badge || !btn) return;

    var unreadStored = state.stored.filter(function (n) {
      return !n.dibaca;
    }).length;
    var total = state.error ? 0 : unreadStored + state.reminders.length;

    if (total > 0) {
      badge.hidden = false;
      badge.textContent = total > 9 ? '9+' : String(total);
      btn.setAttribute('aria-label', total + ' notifikasi belum dibaca');
    } else {
      badge.hidden = true;
      badge.textContent = '';
      btn.setAttribute('aria-label', 'Notifikasi');
    }

    if (markAll) {
      markAll.disabled = unreadStored === 0;
    }
  }

  function createItemButton(opts) {
    var itemBtn = document.createElement('button');
    itemBtn.type = 'button';
    itemBtn.className = 'notif-item' + (opts.unread ? ' notif-item--unread' : '');

    var iconWrap = document.createElement('span');
    iconWrap.className = 'notif-item__icon notif-item__icon--' + (opts.iconType || 'info');
    iconWrap.setAttribute('aria-hidden', 'true');
    iconWrap.innerHTML = ICON_SVG[opts.iconType] || ICON_SVG.info;

    var body = document.createElement('span');
    body.className = 'notif-item__body';

    var title = document.createElement('span');
    title.className = 'notif-item__title';
    title.textContent = opts.judul || '';

    var msg = document.createElement('span');
    msg.className = 'notif-item__msg';
    msg.textContent = opts.pesan || '';

    body.appendChild(title);
    body.appendChild(msg);

    if (opts.timeText) {
      var time = document.createElement('span');
      time.className = 'notif-item__time';
      time.textContent = opts.timeText;
      body.appendChild(time);
    }

    itemBtn.appendChild(iconWrap);
    itemBtn.appendChild(body);

    if (opts.unread) {
      var dot = document.createElement('span');
      dot.className = 'notif-item__dot';
      dot.setAttribute('aria-hidden', 'true');
      itemBtn.appendChild(dot);
    }

    itemBtn.addEventListener('click', opts.onClick);
    return itemBtn;
  }

  function renderPanel() {
    var body = document.getElementById('notifPanelBody');
    if (!body) return;
    body.textContent = '';

    if (state.loading && !state.stored.length && !state.reminders.length && !state.error) {
      var loadingDiv = document.createElement('div');
      loadingDiv.className = 'notif-state';
      loadingDiv.textContent = 'Memuat notifikasi...';
      body.appendChild(loadingDiv);
      return;
    }

    if (state.error) {
      var errDiv = document.createElement('div');
      errDiv.className = 'notif-state';
      var errText = document.createElement('span');
      errText.textContent = state.error;
      var retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'btn btn--outline btn--sm';
      retryBtn.textContent = 'Coba lagi';
      retryBtn.addEventListener('click', function () {
        loadNotifications();
      });
      errDiv.appendChild(errText);
      errDiv.appendChild(retryBtn);
      body.appendChild(errDiv);
      return;
    }

    if (!state.reminders.length && !state.stored.length) {
      var emptyDiv = document.createElement('div');
      emptyDiv.className = 'notif-state';
      emptyDiv.textContent = 'Belum ada notifikasi';
      body.appendChild(emptyDiv);
      return;
    }

    if (state.reminders.length) {
      var remTitle = document.createElement('div');
      remTitle.className = 'notif-section-title';
      remTitle.textContent = 'Pengingat';
      body.appendChild(remTitle);

      state.reminders.forEach(function (rem) {
        body.appendChild(
          createItemButton({
            judul: rem.judul,
            pesan: rem.pesan,
            iconType: rem.iconType || 'info',
            unread: true,
            timeText: rem.timeText || '',
            onClick: function () {
              closePanel(false);
              navigateIfSafe(rem.tautan);
            },
          })
        );
      });
    }

    if (state.stored.length) {
      var latestTitle = document.createElement('div');
      latestTitle.className = 'notif-section-title';
      latestTitle.textContent = 'Terbaru';
      body.appendChild(latestTitle);

      state.stored.forEach(function (n) {
        body.appendChild(
          createItemButton({
            judul: n.judul || 'Notifikasi',
            pesan: n.pesan || '',
            iconType: n.jenis || 'info',
            unread: !n.dibaca,
            timeText: formatWaktuRelatifWIB(n.created_at),
            onClick: function () {
              handleStoredClick(n);
            },
          })
        );
      });
    }
  }

  async function handleStoredClick(item) {
    if (!item) return;
    var link = item.tautan;
    if (!item.dibaca && db()) {
      item.dibaca = true;
      updateBadge();
      renderPanel();
      try {
        var res = await db().from('notifikasi').update({ dibaca: true }).eq('id', item.id);
        if (res.error) console.warn('Gagal menandai notifikasi dibaca:', res.error);
      } catch (err) {
        console.warn('Gagal menandai notifikasi dibaca:', err);
      }
    }
    closePanel(false);
    navigateIfSafe(link);
  }

  async function markAllRead() {
    var client = db();
    if (!client) return;
    var markBtn = document.getElementById('notifMarkAllBtn');
    if (markBtn) markBtn.disabled = true;
    try {
      var res = await client.from('notifikasi').update({ dibaca: true }).eq('dibaca', false);
      if (res.error) throw res.error;
      await loadNotifications();
    } catch (err) {
      console.warn('Gagal menandai semua dibaca:', err);
      state.error = 'Gagal memperbarui status notifikasi.';
      renderPanel();
    }
  }

  async function fetchReminders(client, role) {
    var list = [];
    if (role === 'anggota') {
      var limitDate = addDays(todayWIB(), 3);
      var resAg = await client
        .from('v_angsuran')
        .select('id, no_angsuran, jatuh_tempo, sisa_tagihan')
        .gt('sisa_tagihan', 0)
        .lte('jatuh_tempo', limitDate)
        .order('jatuh_tempo', { ascending: true })
        .order('no_angsuran', { ascending: true })
        .limit(5);
      if (resAg.error) throw resAg.error;
      (resAg.data || []).forEach(function (r) {
        var diff = selisihHari(r.jatuh_tempo);
        var judul = '';
        if (diff === 0) judul = 'Angsuran ke-' + r.no_angsuran + ' jatuh tempo hari ini';
        else if (diff > 0) judul = 'Angsuran ke-' + r.no_angsuran + ' jatuh tempo ' + diff + ' hari lagi';
        else judul = 'Angsuran ke-' + r.no_angsuran + ' terlambat ' + Math.abs(diff) + ' hari';
        list.push({
          judul: judul,
          pesan: 'Sisa tagihan ' + formatRupiah(r.sisa_tagihan),
          tautan: 'anggota-dashboard.html',
          iconType: diff < 0 ? 'terlambat' : 'pembayaran',
          timeText: 'Jatuh tempo ' + formatTanggal(r.jatuh_tempo),
        });
      });
      return list;
    }

    if (role === 'staff') {
      var staffRes = await Promise.all([
        client.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        client.from('simpanan').select('id', { count: 'exact', head: true }).eq('status', 'Menunggu'),
        client.from('pinjaman').select('id', { count: 'exact', head: true }).eq('status', 'Diajukan'),
        client.rpc('ringkasan_jatuh_tempo'),
      ]);
      staffRes.forEach(function (r) {
        if (r && r.error) throw r.error;
      });
      var pendingUsers = Number((staffRes[0] && staffRes[0].count) || 0);
      if (pendingUsers > 0) {
        list.push({
          judul: 'Persetujuan Akun',
          pesan: pendingUsers + ' akun menunggu persetujuan',
          tautan: 'users.html',
          iconType: 'info',
        });
      }
      var pendingPengajuan = Number((staffRes[1] && staffRes[1].count) || 0) + Number((staffRes[2] && staffRes[2].count) || 0);
      if (pendingPengajuan > 0) {
        list.push({
          judul: 'Pengajuan Menunggu',
          pesan: pendingPengajuan + ' pengajuan menunggu',
          tautan: 'pengajuan.html',
          iconType: 'pengajuan',
        });
      }
      var jtData = staffRes[3] ? staffRes[3].data : null;
      var jt = Array.isArray(jtData) ? jtData[0] : jtData;
      if (jt) {
        var terlambat = Number(jt.terlambat || 0);
        var anggotaTelat = Number(jt.anggota_terlambat || 0);
        var hariIni = Number(jt.jatuh_tempo_hari_ini || 0);
        if (terlambat > 0) {
          list.push({
            judul: 'Angsuran Terlambat',
            pesan: terlambat + ' angsuran terlambat (' + anggotaTelat + ' anggota)',
            tautan: 'jatuh-tempo.html',
            iconType: 'terlambat',
          });
        }
        if (hariIni > 0) {
          list.push({
            judul: 'Jatuh Tempo Hari Ini',
            pesan: hariIni + ' angsuran jatuh tempo hari ini',
            tautan: 'jatuh-tempo.html',
            iconType: 'pembayaran',
          });
        }
      }
      return list;
    }

    if (role === 'ketua') {
      var resKetua = await client.rpc('ringkasan_jatuh_tempo');
      if (resKetua.error) throw resKetua.error;
      var kData = Array.isArray(resKetua.data) ? resKetua.data[0] : resKetua.data;
      if (kData && Number(kData.terlambat || 0) > 0) {
        list.push({
          judul: 'Angsuran Terlambat',
          pesan: Number(kData.terlambat) + ' angsuran terlambat (' + Number(kData.anggota_terlambat || 0) + ' anggota)',
          tautan: 'ketua.html',
          iconType: 'terlambat',
        });
      }
      return list;
    }

    return list;
  }

  async function loadNotifications() {
    var client = db();
    if (!client || !state.userId) return;
    state.loading = true;
    state.error = '';
    if (state.open) renderPanel();

    try {
      var results = await Promise.all([
        client
          .from('notifikasi')
          .select('id, jenis, judul, pesan, tautan, dibaca, created_at')
          .eq('user_id', state.userId)
          .order('created_at', { ascending: false })
          .limit(20),
        fetchReminders(client, state.role),
      ]);
      if (results[0].error) throw results[0].error;
      state.stored = results[0].data || [];
      state.reminders = results[1] || [];
    } catch (err) {
      console.warn('Gagal memuat notifikasi:', err);
      state.error = 'Gagal memuat notifikasi.';
      state.stored = [];
      state.reminders = [];
    } finally {
      state.loading = false;
      updateBadge();
      if (state.open) renderPanel();
    }
  }

  function initNotifikasi(opts) {
    if (!opts || !opts.userId || !opts.role) return;
    if (!mountBellUi()) return;

    state.userId = opts.userId;
    state.role = opts.role;

    if (!state.initialized) {
      state.initialized = true;

      state.pollTimer = setInterval(function () {
        if (document.visibilityState === 'visible') {
          loadNotifications();
        }
      }, POLL_MS);

      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') {
          loadNotifications();
        }
      });
    }

    loadNotifications();
  }

  window.initNotifikasi = initNotifikasi;
})();
