/**
 * Panel laporan tanggal + anggota (ketua.html & laporan.html)
 */
(function () {
  'use strict';

  var lastResult = null;
  var anggotaCache = [];
  var selectedSet = {};

  function db() {
    return window.kspClient;
  }

  function pad(n) {
    return String(n).padStart(2, '0');
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function firstOfMonthISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-01';
  }

  function formatRupiah(n) {
    if (window.KSP && typeof window.KSP.formatRupiah === 'function') {
      return window.KSP.formatRupiah(n);
    }
    return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(n || 0);
  }

  function formatDateId(iso) {
    if (window.KSP && typeof window.KSP.formatDateId === 'function') {
      return window.KSP.formatDateId(iso);
    }
    if (!iso) return '—';
    var d = new Date(String(iso).indexOf('T') !== -1 ? iso : iso + 'T00:00:00');
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function csvCell(value) {
    var s = String(value == null ? '' : value);
    if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function dateKey(iso) {
    return String(iso || '').slice(0, 10);
  }

  function inRange(iso, from, to) {
    var d = dateKey(iso);
    if (!d) return false;
    return d >= from && d <= to;
  }

  function qs(root, sel) {
    return root.querySelector(sel);
  }

  function showToast(message, type) {
    if (window.KSP && typeof window.KSP.showToast === 'function') {
      window.KSP.showToast(message, type);
      return;
    }
    window.alert(message);
  }

  function panelHtml() {
    return (
      '<div class="laporan-export__controls glass-panel no-print">' +
      '<div class="laporan-export__dates">' +
      '<div class="form-group"><label class="form-label" for="lxDari">Dari tanggal</label>' +
      '<input class="form-input" type="date" id="lxDari"></div>' +
      '<div class="form-group"><label class="form-label" for="lxSampai">Sampai tanggal</label>' +
      '<input class="form-input" type="date" id="lxSampai"></div>' +
      '</div>' +
      '<div class="laporan-export__members">' +
      '<div class="form-label">Pilih anggota</div>' +
      '<div class="laporan-export__member-tools">' +
      '<input class="form-input laporan-export__search" type="search" id="lxCariAnggota" placeholder="Cari nama atau no. anggota">' +
      '<button type="button" class="btn btn--ghost btn--sm" id="lxPilihSemua">Pilih semua</button>' +
      '<button type="button" class="btn btn--ghost btn--sm" id="lxKosongkan">Kosongkan</button>' +
      '</div>' +
      '<div class="check-list" id="lxAnggotaList"></div>' +
      '</div>' +
      '<div class="laporan-export__jenis">' +
      '<label class="check-row"><input type="checkbox" id="lxJenisSimpanan" checked> Simpanan</label>' +
      '<label class="check-row"><input type="checkbox" id="lxJenisPinjaman" checked> Pinjaman</label>' +
      '</div>' +
      '<p class="laporan-export__error" id="lxError" role="alert"></p>' +
      '<div class="laporan-export__actions">' +
      '<button type="button" class="btn btn--primary" id="lxTerapkan">Terapkan</button>' +
      '<button type="button" class="btn btn--outline" id="lxCsv">Unduh CSV</button>' +
      '<button type="button" class="btn btn--ghost" id="lxPrint">Cetak / Simpan PDF</button>' +
      '</div></div>' +
      '<div class="laporan-export__print-head print-only" id="lxPrintHead"></div>' +
      '<div class="laporan-export__preview" id="lxPreview">' +
      '<div class="glass-panel laporan-export__empty">Terapkan filter untuk melihat pratinjau laporan.</div>' +
      '</div>'
    );
  }

  function setError(root, msg) {
    var el = qs(root, '#lxError');
    if (el) el.textContent = msg || '';
  }

  function syncSelectionFromDom(root) {
    root.querySelectorAll('#lxAnggotaList input[type="checkbox"]').forEach(function (cb) {
      selectedSet[Number(cb.value)] = cb.checked;
    });
  }

  function selectedIds(root) {
    syncSelectionFromDom(root);
    return anggotaCache
      .filter(function (a) {
        return selectedSet[a.id];
      })
      .map(function (a) {
        return a.id;
      });
  }

  function selectedAnggota(root) {
    var ids = selectedIds(root);
    return anggotaCache.filter(function (a) {
      return ids.indexOf(a.id) !== -1;
    });
  }

  function renderAnggotaList(root, query) {
    var list = qs(root, '#lxAnggotaList');
    if (!list) return;
    syncSelectionFromDom(root);
    var q = String(query || '')
      .trim()
      .toLowerCase();
    var rows = anggotaCache.filter(function (a) {
      if (!q) return true;
      return (
        String(a.nama || '')
          .toLowerCase()
          .indexOf(q) !== -1 ||
        String(a.no_anggota || '')
          .toLowerCase()
          .indexOf(q) !== -1
      );
    });
    if (!rows.length) {
      list.innerHTML = '<div class="check-row__meta">Tidak ada anggota yang cocok.</div>';
      return;
    }
    list.innerHTML = rows
      .map(function (a) {
        var on = selectedSet[a.id] !== false;
        return (
          '<label class="check-row"><input type="checkbox" value="' +
          a.id +
          '"' +
          (on ? ' checked' : '') +
          '> <span>' +
          escapeHtml(a.nama || '—') +
          ' <span class="check-row__meta">(' +
          escapeHtml(a.no_anggota || '—') +
          ')</span></span></label>'
        );
      })
      .join('');
  }

  function setAllMembers(root, on) {
    anggotaCache.forEach(function (a) {
      selectedSet[a.id] = on;
    });
    renderAnggotaList(root, qs(root, '#lxCariAnggota').value);
  }

  function validate(root) {
    var dari = qs(root, '#lxDari').value;
    var sampai = qs(root, '#lxSampai').value;
    if (!dari || !sampai) {
      setError(root, 'Tanggal awal dan tanggal akhir wajib diisi.');
      return null;
    }
    if (dari > sampai) {
      setError(root, 'Tanggal awal harus sebelum atau sama dengan tanggal akhir.');
      return null;
    }
    var ids = selectedIds(root);
    if (!ids.length) {
      setError(root, 'Pilih minimal satu anggota.');
      return null;
    }
    var includeSimpanan = qs(root, '#lxJenisSimpanan').checked;
    var includePinjaman = qs(root, '#lxJenisPinjaman').checked;
    if (!includeSimpanan && !includePinjaman) {
      setError(root, 'Pilih minimal satu jenis data.');
      return null;
    }
    setError(root, '');
    return {
      dari: dari,
      sampai: sampai,
      ids: ids,
      includeSimpanan: includeSimpanan,
      includePinjaman: includePinjaman,
      anggota: selectedAnggota(root),
    };
  }

  function anggotaById(id) {
    return anggotaCache.find(function (a) {
      return a.id === Number(id);
    });
  }

  async function fetchAll() {
    var client = db();
    if (!client) throw new Error('Klien Supabase belum siap.');
    var results = await Promise.all([
      client.from('anggota').select('id, nama, no_anggota').order('nama', { ascending: true }),
      client.from('simpanan').select('*').order('tanggal', { ascending: true }),
      client.from('pinjaman').select('*').order('tgl_pinjam', { ascending: true }),
    ]);
    results.forEach(function (r) {
      if (r.error) throw r.error;
    });
    return {
      anggota: results[0].data || [],
      simpanan: results[1].data || [],
      pinjaman: results[2].data || [],
    };
  }

  function buildResult(filters, data) {
    var idSet = {};
    filters.ids.forEach(function (id) {
      idSet[id] = true;
    });
    var simpanan = filters.includeSimpanan
      ? data.simpanan.filter(function (s) {
          return (
            (!s.status || s.status === 'Disetujui') &&
            idSet[s.id_anggota] &&
            inRange(s.tanggal, filters.dari, filters.sampai)
          );
        })
      : [];
    var pinjaman = filters.includePinjaman
      ? data.pinjaman.filter(function (p) {
          return (
            (p.status === 'Lancar' || p.status === 'Menunggak' || p.status === 'Lunas') &&
            idSet[p.id_anggota] &&
            inRange(p.tgl_pinjam, filters.dari, filters.sampai)
          );
        })
      : [];

    var totalSimpanan = simpanan.reduce(function (sum, s) {
      return sum + Number(s.jumlah || 0);
    }, 0);
    var totalDisalurkan = pinjaman.reduce(function (sum, p) {
      return sum + Number(p.jumlah_pinjam || 0);
    }, 0);
    var totalTunggak = pinjaman
      .filter(function (p) {
        return p.status === 'Menunggak';
      })
      .reduce(function (sum, p) {
        return sum + Number(p.sisa_angsuran || 0);
      }, 0);

    return {
      filters: filters,
      simpanan: simpanan,
      pinjaman: pinjaman,
      totalSimpanan: totalSimpanan,
      totalDisalurkan: totalDisalurkan,
      totalTunggak: totalTunggak,
      empty: !simpanan.length && !pinjaman.length,
    };
  }

  function kpiCard(label, value, sub) {
    return (
      '<article class="glass-panel kpi-card"><div class="kpi-card__label">' +
      label +
      '</div><div class="kpi-card__value">' +
      value +
      '</div><div class="kpi-card__sub">' +
      sub +
      '</div></article>'
    );
  }

  function renderPreview(root, result) {
    var preview = qs(root, '#lxPreview');
    var printHead = qs(root, '#lxPrintHead');
    if (!preview) return;

    var f = result.filters;
    var names = f.anggota
      .map(function (a) {
        return (a.nama || '—') + ' (' + (a.no_anggota || '—') + ')';
      })
      .join(', ');

    if (printHead) {
      printHead.innerHTML =
        '<h1>KSP Amanah Digital</h1>' +
        '<p>Laporan Koperasi</p>' +
        '<p>Periode: ' +
        escapeHtml(formatDateId(f.dari)) +
        ' sampai ' +
        escapeHtml(formatDateId(f.sampai)) +
        '</p>' +
        '<p>Anggota terpilih: ' +
        escapeHtml(names) +
        '</p>';
    }

    if (result.empty) {
      preview.innerHTML = '<div class="glass-panel laporan-export__empty">Tidak ada data</div>';
      return;
    }

    var simRows = result.simpanan
      .map(function (s) {
        var ag = anggotaById(s.id_anggota);
        return (
          '<tr><td>' +
          escapeHtml(ag && ag.nama ? ag.nama : '—') +
          '</td><td>' +
          escapeHtml(ag && ag.no_anggota ? ag.no_anggota : '—') +
          '</td><td>' +
          escapeHtml(s.jenis || '—') +
          '</td><td>' +
          formatRupiah(s.jumlah) +
          '</td><td>' +
          formatDateId(s.tanggal) +
          '</td></tr>'
        );
      })
      .join('');

    var pinRows = result.pinjaman
      .map(function (p) {
        var ag = anggotaById(p.id_anggota);
        return (
          '<tr><td>' +
          escapeHtml(ag && ag.nama ? ag.nama : '—') +
          '</td><td>' +
          escapeHtml(ag && ag.no_anggota ? ag.no_anggota : '—') +
          '</td><td>' +
          formatRupiah(p.jumlah_pinjam) +
          '</td><td>' +
          escapeHtml(p.tenor != null ? p.tenor + ' bln' : '—') +
          '</td><td>' +
          formatDateId(p.tgl_pinjam) +
          '</td><td>' +
          formatRupiah(p.sisa_angsuran) +
          '</td><td>' +
          escapeHtml(p.status || '—') +
          '</td></tr>'
        );
      })
      .join('');

    var html = '<div class="kpi-grid">' +
      kpiCard('Total simpanan masuk', formatRupiah(result.totalSimpanan), result.simpanan.length + ' transaksi') +
      kpiCard('Pinjaman disalurkan', formatRupiah(result.totalDisalurkan), result.pinjaman.length + ' kontrak') +
      kpiCard('Total tunggakan', formatRupiah(result.totalTunggak), 'Status menunggak') +
      '</div>';

    if (f.includeSimpanan) {
      html +=
        '<section class="glass-panel table-panel"><div class="chart-panel__head" style="padding: 1rem 1.15rem 0;"><h2 class="chart-panel__title">Daftar Simpanan</h2></div>' +
        '<div class="table-scroll"><table class="data-table"><thead><tr><th>Nama</th><th>No. Anggota</th><th>Jenis</th><th>Nominal</th><th>Tanggal</th></tr></thead><tbody>' +
        (simRows || '<tr><td colspan="5">Tidak ada data</td></tr>') +
        '</tbody></table></div></section>';
    }
    if (f.includePinjaman) {
      html +=
        '<section class="glass-panel table-panel"><div class="chart-panel__head" style="padding: 1rem 1.15rem 0;"><h2 class="chart-panel__title">Daftar Pinjaman</h2></div>' +
        '<div class="table-scroll"><table class="data-table"><thead><tr><th>Nama</th><th>No. Anggota</th><th>Plafon</th><th>Tenor</th><th>Tgl Pinjam</th><th>Sisa</th><th>Status</th></tr></thead><tbody>' +
        (pinRows || '<tr><td colspan="7">Tidak ada data</td></tr>') +
        '</tbody></table></div></section>';
    }
    preview.innerHTML = html;
  }

  function csvLines(result) {
    var f = result.filters;
    var lines = [];
    lines.push(['Laporan Koperasi KSP Amanah Digital'].map(csvCell).join(','));
    lines.push(['Periode', f.dari, 'sampai', f.sampai].map(csvCell).join(','));
    lines.push(
      ['Anggota terpilih']
        .concat(
          f.anggota.map(function (a) {
            return (a.nama || '') + ' (' + (a.no_anggota || '') + ')';
          })
        )
        .map(csvCell)
        .join(',')
    );
    lines.push('');
    lines.push(['RINGKASAN'].map(csvCell).join(','));
    lines.push(['Indikator', 'Nilai'].map(csvCell).join(','));
    lines.push(['Total simpanan masuk', result.totalSimpanan].map(csvCell).join(','));
    lines.push(['Jumlah pinjaman disalurkan', result.totalDisalurkan].map(csvCell).join(','));
    lines.push(['Total tunggakan', result.totalTunggak].map(csvCell).join(','));
    lines.push('');
    lines.push(['DAFTAR SIMPANAN'].map(csvCell).join(','));
    lines.push(['Nama', 'No. Anggota', 'Jenis', 'Nominal', 'Tanggal'].map(csvCell).join(','));
    result.simpanan.forEach(function (s) {
      var ag = anggotaById(s.id_anggota) || {};
      lines.push([ag.nama || '', ag.no_anggota || '', s.jenis || '', s.jumlah || 0, dateKey(s.tanggal)].map(csvCell).join(','));
    });
    lines.push('');
    lines.push(['DAFTAR PINJAMAN'].map(csvCell).join(','));
    lines.push(['Nama', 'No. Anggota', 'Plafon', 'Tenor', 'Tgl Pinjam', 'Sisa', 'Status'].map(csvCell).join(','));
    result.pinjaman.forEach(function (p) {
      var ag = anggotaById(p.id_anggota) || {};
      lines.push(
        [ag.nama || '', ag.no_anggota || '', p.jumlah_pinjam || 0, p.tenor || '', dateKey(p.tgl_pinjam), p.sisa_angsuran || 0, p.status || ''].map(csvCell).join(',')
      );
    });
    return lines.join('\r\n');
  }

  function downloadCsv(result) {
    var f = result.filters;
    var name = 'laporan-koperasi_' + f.dari + '_sampai_' + f.sampai + '.csv';
    var blob = new Blob(['\uFEFF' + csvLines(result)], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function bind(root, data) {
    qs(root, '#lxDari').value = firstOfMonthISO();
    qs(root, '#lxSampai').value = todayISO();
    renderAnggotaList(root, '');

    qs(root, '#lxCariAnggota').addEventListener('input', function (e) {
      renderAnggotaList(root, e.target.value);
    });
    qs(root, '#lxPilihSemua').addEventListener('click', function () {
      if (!qs(root, '#lxAnggotaList').querySelectorAll('input[type="checkbox"]').length) {
        renderAnggotaList(root, qs(root, '#lxCariAnggota').value);
      }
      setAllMembers(root, true);
    });
    qs(root, '#lxKosongkan').addEventListener('click', function () {
      setAllMembers(root, false);
    });

    qs(root, '#lxTerapkan').addEventListener('click', function () {
      var filters = validate(root);
      if (!filters) return;
      lastResult = buildResult(filters, data);
      renderPreview(root, lastResult);
      if (lastResult.empty) showToast('Tidak ada data', 'error');
    });

    qs(root, '#lxCsv').addEventListener('click', function () {
      var filters = validate(root);
      if (!filters) return;
      var result = buildResult(filters, data);
      lastResult = result;
      renderPreview(root, result);
      if (result.empty) {
        showToast('Tidak ada data', 'error');
        return;
      }
      downloadCsv(result);
    });

    qs(root, '#lxPrint').addEventListener('click', function () {
      var filters = validate(root);
      if (!filters) return;
      var result = buildResult(filters, data);
      lastResult = result;
      renderPreview(root, result);
      if (result.empty) {
        showToast('Tidak ada data', 'error');
        return;
      }
      window.print();
    });
  }

  async function init() {
    var root = document.getElementById('laporanExportRoot');
    if (!root) return;
    try {
      if (window.kspAuthReady) await window.kspAuthReady;
    } catch (e) {
      return;
    }
    if (!db()) return;
    root.classList.add('laporan-export');
    root.innerHTML = panelHtml();
    try {
      var data = await fetchAll();
      anggotaCache = data.anggota;
      selectedSet = {};
      anggotaCache.forEach(function (a) {
        selectedSet[a.id] = true;
      });
      bind(root, data);
    } catch (err) {
      setError(root, (err && err.message) || 'Gagal memuat data laporan.');
      showToast((err && err.message) || 'Gagal memuat data laporan.', 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
