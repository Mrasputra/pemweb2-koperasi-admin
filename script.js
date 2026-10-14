/**
 * KSP Amanah Digital — UI + data Supabase
 */

(function () {
  'use strict';

  var cache = { anggota: [], simpanan: [], pinjaman: [] };

  function db() {
    return window.kspClient;
  }

  function getData(key) {
    return cache[key] || [];
  }

  function ensureLoadingEl() {
    var el = document.getElementById('appLoading');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'appLoading';
    el.className = 'app-loading';
    el.hidden = true;
    el.innerHTML = '<div class="app-loading__box glass-panel">Memuat data...</div>';
    document.body.appendChild(el);
    return el;
  }

  function showLoading(on) {
    var el = ensureLoadingEl();
    el.hidden = !on;
  }

  async function fetchTable(name) {
    var client = db();
    if (!client) throw new Error('Klien Supabase belum siap.');
    var result = await client.from(name).select('*').order('id', { ascending: true });
    if (result.error) throw result.error;
    return result.data || [];
  }

  async function loadAll() {
    showLoading(true);
    try {
      var results = await Promise.all([fetchTable('anggota'), fetchTable('simpanan'), fetchTable('pinjaman')]);
      cache.anggota = results[0];
      cache.simpanan = results[1];
      cache.pinjaman = results[2];
    } catch (err) {
      showToast((err && err.message) || 'Gagal memuat data dari database.', 'error');
      throw err;
    } finally {
      showLoading(false);
    }
  }

  /* ——— Format helpers ——— */
  function formatRupiah(n) {
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(n);
  }

  function formatDateId(iso) {
    if (!iso) return '—';
    const d = new Date(iso.includes('T') ? iso : iso + 'T00:00:00');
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

  /* ——— Toast ——— */
  function showToast(message, type) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast toast--' + (type || 'success');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 3200);
  }

  /* ——— Confirm modal ——— */
  let confirmResolve = null;

  function openConfirm(title, text) {
    return new Promise(function (resolve) {
      const backdrop = document.getElementById('confirmModal');
      const titleEl = document.getElementById('confirmModalTitle');
      const textEl = document.getElementById('confirmModalText');
      if (!backdrop) {
        resolve(window.confirm(text || title));
        return;
      }
      confirmResolve = resolve;
      if (titleEl) titleEl.textContent = title || 'Konfirmasi';
      if (textEl) textEl.textContent = text || 'Apakah Anda yakin?';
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
    const page = document.body.dataset.page;
    if (!page) return;

    document.querySelectorAll('.nav__link, .nav__sublink').forEach(function (el) {
      el.classList.remove('is-active');
    });

    const active = document.querySelector('[data-nav="' + page + '"]');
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

  function findAnggota(id) {
    return getData('anggota').find(function (a) {
      return a.id === Number(id);
    });
  }

  function todayISO() {
    var d = new Date();
    var month = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + month + '-' + day;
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

  function statusSelectClass(status) {
    if (status === 'Lancar') return 'status-select--cyan';
    if (status === 'Menunggak') return 'status-select--danger';
    if (status === 'Lunas') return 'status-select--success';
    return '';
  }

  function statusBadge(status) {
    var map = {
      Aktif: 'success',
      Nonaktif: 'muted',
      Lancar: 'cyan',
      Menunggak: 'danger',
      Lunas: 'success',
      Selesai: 'success',
      Tertunda: 'warning',
    };
    var cls = map[status] || 'muted';
    var dot = cls === 'success' || cls === 'muted' ? '<span class="badge__dot"></span>' : '';
    return '<span class="badge badge--' + cls + '">' + dot + status + '</span>';
  }

  /* ——— Dashboard ——— */
  function initDashboard() {
    var kpiEl = document.getElementById('dashboardKpi');
    if (!kpiEl) return;

    var anggota = getData('anggota');
    var simpanan = getData('simpanan');
    var pinjaman = getData('pinjaman');

    var totalSimpanan = simpanan.reduce(function (s, x) {
      return s + Number(x.jumlah || 0);
    }, 0);
    var pinjamanAktif = pinjaman.filter(function (p) {
      return p.status !== 'Lunas';
    });
    var totalPinjaman = pinjamanAktif.reduce(function (s, p) {
      return s + Number(p.sisa_angsuran || 0);
    }, 0);
    var tunggak = pinjaman.filter(function (p) {
      return p.status === 'Menunggak';
    });
    var totalTunggak = tunggak.reduce(function (s, p) {
      return s + Number(p.sisa_angsuran || 0);
    }, 0);
    var rasio = totalPinjaman ? ((totalTunggak / totalPinjaman) * 100).toFixed(1) : '0';

    kpiEl.innerHTML =
      kpiCard('Total Anggota', anggota.length.toLocaleString('id-ID') + ' Orang', '+12 Anggota Baru', 'up', 'cyan', 'users') +
      kpiCard('Total Simpanan Kas', formatRupiah(totalSimpanan), 'Akumulasi transaksi simpanan', '', 'green', 'wallet') +
      kpiCard('Pinjaman Berjalan', formatRupiah(totalPinjaman), pinjamanAktif.length + ' pinjaman aktif', '', 'gold', 'loan') +
      kpiCard('Tunggakan (NPL)', formatRupiah(totalTunggak), 'Rasio ' + rasio + '%', 'down', 'red', 'alert', true);

    renderRecentTransactions(anggota, simpanan, pinjaman);
    renderCharts(simpanan, pinjaman, totalSimpanan, simpanan.length);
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
          '</td><td style="color:var(--success)">' +
          formatRupiah(s.jumlah) +
          '</td><td>' +
          formatDateId(s.tanggal) +
          '</td><td>' +
          statusBadge('Selesai') +
          '</td></tr>'
        );
      });
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6">Belum ada transaksi.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.join('');
  }

  function renderCharts(simpanan, pinjaman, totalSimpanan, txCount) {
    var months = ['Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt'];
    var wajib = [42, 48, 51, 55, 58, 62].map(function (v) {
      return v * 1e6;
    });
    var sukarela = [28, 30, 33, 36, 38, 41].map(function (v) {
      return v * 1e6;
    });

    var avgEl = document.getElementById('statAvg');
    var inflowEl = document.getElementById('statInflow');
    var txEl = document.getElementById('statTx');
    if (avgEl) avgEl.textContent = formatRupiah(Math.round(totalSimpanan / Math.max(simpanan.length, 1)));
    if (inflowEl) inflowEl.textContent = formatRupiah(simpanan[0]?.jumlah || 0);
    if (txEl) txEl.textContent = txCount + ' transaksi';

    var lineCanvas = document.getElementById('chartSimpanan');
    if (lineCanvas && typeof Chart !== 'undefined') {
      var existingLine = typeof Chart.getChart === 'function' ? Chart.getChart(lineCanvas) : null;
      if (existingLine) existingLine.destroy();
      new Chart(lineCanvas, {
        type: 'line',
        data: {
          labels: months,
          datasets: [
            {
              label: 'Wajib',
              data: wajib,
              borderColor: '#00d4ff',
              backgroundColor: 'rgba(0, 212, 255, 0.12)',
              fill: true,
              tension: 0.35,
            },
            {
              label: 'Sukarela',
              data: sukarela,
              borderColor: '#60a5fa',
              backgroundColor: 'rgba(96, 165, 250, 0.08)',
              fill: true,
              tension: 0.35,
            },
          ],
        },
        options: chartLineOptions(),
      });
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
              backgroundColor: ['#22d3ee', '#ef4444', '#4ade80'],
              borderWidth: 0,
            },
          ],
        },
        options: chartDonutOptions(),
      });
    }

    var legend = document.getElementById('donutLegend');
    if (legend) {
      legend.innerHTML = [
        { label: 'Kolektibilitas Lancar', color: '#22d3ee', val: lancar },
        { label: 'Menunggak (Kol 2–4)', color: '#ef4444', val: menunggak },
        { label: 'Lunas', color: '#4ade80', val: lunas },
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

  function chartLineOptions() {
    return {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          ticks: { color: '#cbd5e1' },
          grid: { color: 'rgba(255,255,255,0.08)' },
        },
        y: {
          ticks: {
            color: '#cbd5e1',
            callback: function (v) {
              return (v / 1e6).toFixed(0) + ' jt';
            },
          },
          grid: { color: 'rgba(255,255,255,0.08)' },
        },
      },
      plugins: {
        legend: {
          labels: { color: '#e2e8f0' },
        },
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

    document.getElementById('anggotaSearch')?.addEventListener('input', function (e) {
      anggotaState.search = e.target.value.trim().toLowerCase();
      anggotaState.page = 1;
      renderAnggotaTable();
    });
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
          await loadAll();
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
      kpiCard('Total Anggota Terdaftar', all.length.toLocaleString('id-ID') + ' Orang', '+18 anggota bulan ini', 'up', 'cyan', '') +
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

    var params = new URLSearchParams(window.location.search);
    var editId = params.get('id');
    if (editId) {
      (async function () {
        var row = findAnggota(editId);
        if (!row) {
          try {
            var one = await db().from('anggota').select('*').eq('id', Number(editId)).maybeSingle();
            if (one.error) throw one.error;
            row = one.data;
          } catch (err) {
            showToast((err && err.message) || 'Gagal memuat data anggota.', 'error');
            return;
          }
        }
        if (!row) return;
        document.getElementById('formPageTitle').textContent = 'Edit Anggota';
        document.getElementById('formBreadcrumb').textContent = 'Edit Anggota';
        document.getElementById('anggotaId').value = row.id;
        document.getElementById('no_anggota').value = row.no_anggota;
        document.getElementById('nama').value = row.nama;
        document.getElementById('alamat').value = row.alamat;
        document.getElementById('no_hp').value = row.no_hp;
        document.getElementById('tgl_gabung').value = row.tgl_gabung;
        document.getElementById('status').value = row.status;
      })();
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
      var idVal = Number(document.getElementById('anggotaId').value) || 0;
      showLoading(true);
      try {
        var result;
        if (idVal) result = await db().from('anggota').update(payload).eq('id', idVal);
        else result = await db().from('anggota').insert(payload);
        if (result.error) throw result.error;
        showToast(editId ? 'Data anggota diperbarui.' : 'Anggota baru ditambahkan.', 'success');
        window.location.href = 'anggota.html';
      } catch (err) {
        showToast((err && err.message) || 'Gagal menyimpan anggota.', 'error');
      } finally {
        showLoading(false);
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
    var rows = getData('simpanan');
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
          '</td><td style="color:var(--success)">' +
          formatRupiah(s.jumlah) +
          '</td><td>' +
          formatDateId(s.tanggal) +
          '</td><td>' +
          statusBadge('Selesai') +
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
        });
        if (result.error) throw result.error;
        await loadAll();
        closeFormModal('formModalSimpanan');
        renderSimpananTable();
        showToast('Simpanan berhasil dicatat.', 'success');
      } catch (err) {
        showToast((err && err.message) || 'Gagal menyimpan simpanan.', 'error');
      } finally {
        showLoading(false);
      }
    });
  }

  function renderPinjamanTable() {
    var tbody = document.getElementById('pinjamanTableBody');
    if (!tbody) return;
    var anggota = getData('anggota');
    var rows = getData('pinjaman');
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="7">Belum ada transaksi pinjaman.</td></tr>';
      return;
    }
    tbody.innerHTML = rows
      .map(function (p) {
        var ag = anggota.find(function (a) {
          return a.id === p.id_anggota;
        });
        return (
          '<tr><td>PJ-' +
          String(p.id).padStart(4, '0') +
          '</td><td>' +
          (ag?.nama || '—') +
          '</td><td>' +
          formatRupiah(p.jumlah_pinjam) +
          '</td><td>' +
          p.tenor +
          ' bln</td><td>' +
          formatDateId(p.tgl_pinjam) +
          '</td><td>' +
          formatRupiah(p.sisa_angsuran) +
          '</td><td>' +
          '<select class="status-select ' +
          statusSelectClass(p.status) +
          '" data-pinjaman-id="' +
          p.id +
          '" aria-label="Ubah status pinjaman">' +
          ['Lancar', 'Menunggak', 'Lunas']
            .map(function (st) {
              return '<option value="' + st + '"' + (st === p.status ? ' selected' : '') + '>' + st + '</option>';
            })
            .join('') +
          '</select></td></tr>'
        );
      })
      .join('');
  }

  function initPinjamanPage() {
    var tbody = document.getElementById('pinjamanTableBody');
    if (!tbody) return;

    renderPinjamanTable();
    fillAktifAnggotaSelect(document.getElementById('pinjaman_id_anggota'));
    bindRupiahInput(document.getElementById('pinjaman_jumlah'));

    document.getElementById('pinjaman_jumlah')?.addEventListener('input', function () {
      var sisa = document.getElementById('pinjaman_sisa');
      var n = parseNominal(this.value);
      if (sisa) sisa.value = n ? formatRupiah(n) : '';
    });

    document.getElementById('btnAjukanPinjaman')?.addEventListener('click', async function () {
      var form = document.getElementById('formPinjaman');
      form?.reset();
      ['pinjaman_id_anggota', 'pinjaman_jumlah', 'pinjaman_tenor', 'pinjaman_tgl'].forEach(function (name) {
        setFieldError(name, '');
      });
      await fillAktifAnggotaSelect(document.getElementById('pinjaman_id_anggota'));
      var tgl = document.getElementById('pinjaman_tgl');
      if (tgl) tgl.value = todayISO();
      var sisa = document.getElementById('pinjaman_sisa');
      if (sisa) sisa.value = '';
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
      if (!tenor || tenor < 1) {
        setFieldError('pinjaman_tenor', 'Tenor minimal 1 bulan.');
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
        await loadAll();
        closeFormModal('formModalPinjaman');
        renderPinjamanTable();
        showToast('Pengajuan pinjaman berhasil dicatat.', 'success');
      } catch (err) {
        showToast((err && err.message) || 'Gagal mengajukan pinjaman.', 'error');
      } finally {
        showLoading(false);
      }
    });

    tbody.addEventListener('change', async function (e) {
      var select = e.target.closest('[data-pinjaman-id]');
      if (!select) return;
      var id = Number(select.getAttribute('data-pinjaman-id'));
      var status = select.value;
      var patch = { status: status };
      if (status === 'Lunas') patch.sisa_angsuran = 0;
      showLoading(true);
      try {
        var result = await db().from('pinjaman').update(patch).eq('id', id);
        if (result.error) throw result.error;
        await loadAll();
        renderPinjamanTable();
        showToast('Status pinjaman berhasil diperbarui', 'success');
      } catch (err) {
        showToast((err && err.message) || 'Gagal memperbarui status.', 'error');
        await loadAll();
        renderPinjamanTable();
      } finally {
        showLoading(false);
      }
    });
  }

  /* ——— Laporan ——— */
  function initLaporanPage() {
    if (!document.getElementById('laporanKpi')) return;

    var anggota = getData('anggota');
    var simpanan = getData('simpanan');
    var pinjaman = getData('pinjaman');
    var periode = new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
    var periodeEl = document.getElementById('laporanPeriodePrint');
    if (periodeEl) periodeEl.textContent = periode;

    var totalSimpanan = simpanan.reduce(function (s, x) {
      return s + Number(x.jumlah || 0);
    }, 0);
    var totalPinjaman = pinjaman.reduce(function (s, p) {
      return s + Number(p.sisa_angsuran || 0);
    }, 0);
    var tunggak = pinjaman
      .filter(function (p) {
        return p.status === 'Menunggak';
      })
      .reduce(function (s, p) {
        return s + Number(p.sisa_angsuran || 0);
      }, 0);

    document.getElementById('laporanKpi').innerHTML =
      kpiCard('Periode', periode, 'Rekap operasional koperasi', '', 'cyan', '') +
      kpiCard('Total Anggota', String(anggota.length), 'Terdaftar aktif/nonaktif', '', 'green', '') +
      kpiCard('Total Simpanan', formatRupiah(totalSimpanan), simpanan.length + ' transaksi', '', 'green', '') +
      kpiCard('Tunggakan', formatRupiah(tunggak), 'Dari portofolio pinjaman', 'down', 'red', '', true);

    var summaryBody = document.querySelector('#laporanSummaryTable tbody');
    if (summaryBody) {
      summaryBody.innerHTML =
        '<tr><td>Total Pinjaman Berjalan</td><td>' +
        formatRupiah(totalPinjaman) +
        '</td><td>Sisa pokok + bunga</td></tr>' +
        '<tr><td>Anggota Aktif</td><td>' +
        anggota.filter(function (a) {
          return a.status === 'Aktif';
        }).length +
        '</td><td>Status partisipatif</td></tr>' +
        '<tr><td>Rasio Tunggakan</td><td>' +
        (totalPinjaman ? ((tunggak / totalPinjaman) * 100).toFixed(1) : 0) +
        '%</td><td>Indikator risiko</td></tr>';
    }

    var pjBody = document.getElementById('laporanPinjamanBody');
    if (pjBody) {
      pjBody.innerHTML = pinjaman
        .map(function (p) {
          var ag = anggota.find(function (a) {
            return a.id === p.id_anggota;
          });
          return (
            '<tr><td>' +
            (ag?.nama || '—') +
            '</td><td>' +
            formatRupiah(p.jumlah_pinjam) +
            '</td><td>' +
            formatRupiah(p.sisa_angsuran) +
            '</td><td>' +
            statusBadge(p.status) +
            '</td></tr>'
          );
        })
        .join('');
    }

    document.getElementById('btnPrintLaporan')?.addEventListener('click', function () {
      window.print();
    });
  }

  function initAnggotaPortal() {
    var kpi = document.getElementById('anggotaPortalKpi');
    if (!kpi) return;
    var profile = window.kspProfile || {};
    var allAnggota = getData('anggota');
    var mine = allAnggota.filter(function (a) {
      return profile.nama && a.nama && a.nama.toLowerCase() === String(profile.nama).toLowerCase();
    });
    if (!mine.length && allAnggota.length === 1) mine = allAnggota;
    var ids = mine.map(function (a) {
      return a.id;
    });
    var simpanan = getData('simpanan').filter(function (s) {
      return !ids.length || ids.indexOf(s.id_anggota) !== -1;
    });
    var pinjaman = getData('pinjaman').filter(function (p) {
      return !ids.length || ids.indexOf(p.id_anggota) !== -1;
    });
    if (ids.length) {
      simpanan = getData('simpanan').filter(function (s) {
        return ids.indexOf(s.id_anggota) !== -1;
      });
      pinjaman = getData('pinjaman').filter(function (p) {
        return ids.indexOf(p.id_anggota) !== -1;
      });
    }
    var totalSimpan = simpanan.reduce(function (s, x) {
      return s + Number(x.jumlah || 0);
    }, 0);
    var sisaPinjam = pinjaman.reduce(function (s, p) {
      return s + Number(p.sisa_angsuran || 0);
    }, 0);
    var meta = document.getElementById('anggotaPortalMeta');
    if (meta) {
      meta.textContent = mine.length ? mine[0].nama + ' · ' + mine[0].no_anggota : 'Data mengikuti kebijakan RLS akun Anda';
    }
    kpi.innerHTML =
      kpiCard('Total Simpanan', formatRupiah(totalSimpan), simpanan.length + ' transaksi', '', 'green', 'wallet') +
      kpiCard('Sisa Pinjaman', formatRupiah(sisaPinjam), pinjaman.length + ' kontrak', '', 'gold', 'loan');

    var sb = document.getElementById('anggotaPortalSimpanan');
    if (sb) {
      sb.innerHTML = simpanan.length
        ? simpanan
            .map(function (s) {
              return '<tr><td>' + formatDateId(s.tanggal) + '</td><td>' + s.jenis + '</td><td>' + formatRupiah(s.jumlah) + '</td></tr>';
            })
            .join('')
        : '<tr><td colspan="3">Belum ada simpanan.</td></tr>';
    }
    var pb = document.getElementById('anggotaPortalPinjaman');
    if (pb) {
      pb.innerHTML = pinjaman.length
        ? pinjaman
            .map(function (p) {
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
                statusBadge(p.status) +
                '</td></tr>'
              );
            })
            .join('')
        : '<tr><td colspan="5">Belum ada pinjaman.</td></tr>';
    }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    try {
      if (window.kspAuthReady) await window.kspAuthReady;
    } catch (e) {
      return;
    }
    if (!db()) return;
    initLayout();
    try {
      await loadAll();
    } catch (e) {
      return;
    }
    updateNavAnggotaCount();
    initDashboard();
    initAnggotaPage();
    initFormAnggota();
    initSimpananPage();
    initPinjamanPage();
    initLaporanPage();
    initAnggotaPortal();
  });

  window.KSP = {
    getData,
    loadAll,
    formatRupiah,
    formatDateId,
    initials,
    showToast,
    openConfirm,
    updateNavAnggotaCount,
  };
})();
