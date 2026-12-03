/**
 * Panel laporan tanggal + anggota (ketua.html & laporan.html)
 */
(function () {
  'use strict';

  var lastResult = null;
  var exportReady = false;
  var anggotaCache = [];
  var selectedAnggotaIds = new Set();

  function db() {
    return window.kspClient;
  }

  function formatLocalDate(date) {
    if (window.KSP && typeof window.KSP.formatLocalDate === 'function') {
      return window.KSP.formatLocalDate(date);
    }
    var d = date instanceof Date ? date : new Date();
    var month = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + month + '-' + day;
  }

  function localDateKey(value) {
    if (window.KSP && typeof window.KSP.localDateKey === 'function') {
      return window.KSP.localDateKey(value);
    }
    if (!value) return '';
    var s = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    var d = new Date(s);
    if (isNaN(d.getTime())) return '';
    return formatLocalDate(d);
  }

  function todayISO() {
    if (window.KSP && typeof window.KSP.todayWIB === 'function') {
      return window.KSP.todayWIB();
    }
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  }

  function firstOfMonthISO() {
    return todayISO().slice(0, 7) + '-01';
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
    return localDateKey(iso);
  }

  function inRange(iso, from, to) {
    var d = localDateKey(iso);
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
      '<div class="laporan-filter__row">' +
      '<div class="form-group"><label class="form-label" for="lxDari">Dari tanggal</label>' +
      '<input class="form-input" type="date" id="lxDari"></div>' +
      '<div class="form-group"><label class="form-label" for="lxSampai">Sampai tanggal</label>' +
      '<input class="form-input" type="date" id="lxSampai"></div>' +
      '<div class="form-group"><span class="form-label">Preset</span>' +
      '<div class="laporan-filter__presets" role="group" aria-label="Preset periode">' +
      '<button type="button" class="btn btn--ghost btn--sm" data-lx-preset="bulan-ini">Bulan ini</button>' +
      '<button type="button" class="btn btn--ghost btn--sm" data-lx-preset="bulan-lalu">Bulan lalu</button>' +
      '<button type="button" class="btn btn--ghost btn--sm" data-lx-preset="30-hari">30 hari</button>' +
      '<button type="button" class="btn btn--ghost btn--sm" data-lx-preset="tahun-ini">Tahun ini</button>' +
      '</div></div></div>' +
      '<p class="form-hint">Kolom tanggal mengikuti bahasa browser. Hasil laporan memakai format Indonesia.</p>' +
      '<p class="form-error" id="lxDateError" role="alert"></p>' +
      '<div class="laporan-filter__jenis">' +
      '<span class="form-label">Jenis data</span>' +
      '<label class="chip-toggle"><input type="checkbox" id="lxJenisSimpanan" checked><span>Simpanan</span></label>' +
      '<label class="chip-toggle"><input type="checkbox" id="lxJenisPinjaman" checked><span>Pinjaman</span></label>' +
      '<label class="chip-toggle"><input type="checkbox" id="lxJenisAngsuran" checked><span>Angsuran</span></label>' +
      '</div>' +
      '<div class="laporan-export__members">' +
      '<div class="form-label">Pilih anggota</div>' +
      '<div class="laporan-export__member-tools">' +
      '<input class="form-input laporan-export__search" type="search" id="lxCariAnggota" placeholder="Cari nama atau no. anggota">' +
      '<span class="laporan-export__count" id="lxAnggotaCount">0 dari 0 anggota dipilih</span>' +
      '<button type="button" class="btn btn--ghost btn--sm" id="lxPilihSemua">Pilih semua</button>' +
      '<button type="button" class="btn btn--ghost btn--sm" id="lxKosongkan">Kosongkan</button>' +
      '</div>' +
      '<div class="member-grid" id="lxAnggotaList"></div>' +
      '</div>' +
      '<p class="laporan-export__error" id="lxError" role="alert"></p>' +
      '<div class="laporan-export__actions">' +
      '<button type="button" class="btn btn--primary" id="lxTerapkan">Terapkan</button>' +
      '<button type="button" class="btn btn--outline" id="lxCsv" disabled title="Terapkan filter dulu">Unduh CSV</button>' +
      '<button type="button" class="btn btn--ghost" id="lxPrint" disabled title="Terapkan filter dulu">Cetak / Simpan PDF</button>' +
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

  function memberQuery(root) {
    var input = qs(root, '#lxCariAnggota');
    return String((input && input.value) || '')
      .trim()
      .toLowerCase();
  }

  function visibleAnggota(root) {
    var q = memberQuery(root);
    return anggotaCache.filter(function (a) {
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
  }

  function selectedIds() {
    return anggotaCache
      .filter(function (a) {
        return selectedAnggotaIds.has(Number(a.id));
      })
      .map(function (a) {
        return Number(a.id);
      });
  }

  function selectedAnggota() {
    return anggotaCache.filter(function (a) {
      return selectedAnggotaIds.has(Number(a.id));
    });
  }

  function updateMemberCount(root) {
    var el = qs(root, '#lxAnggotaCount');
    if (!el) return;
    el.textContent = selectedAnggotaIds.size + ' dari ' + anggotaCache.length + ' anggota dipilih';
  }

  function renderAnggotaList(root) {
    var list = qs(root, '#lxAnggotaList');
    if (!list) return;
    var scroll = list.scrollTop;
    var rows = visibleAnggota(root);
    if (!rows.length) {
      list.innerHTML = '<div class="check-row__meta">Tidak ada anggota yang cocok.</div>';
      updateMemberCount(root);
      return;
    }
    list.innerHTML = rows
      .map(function (a) {
        var id = Number(a.id);
        var on = selectedAnggotaIds.has(id);
        return (
          '<label class="member-check"><input type="checkbox" data-anggota-id="' +
          id +
          '"' +
          (on ? ' checked' : '') +
          '><span class="member-check__box" aria-hidden="true"></span><span class="member-check__text"><span class="member-check__name">' +
          escapeHtml(a.nama || '—') +
          '</span><span class="member-check__meta">' +
          escapeHtml(a.no_anggota || '—') +
          '</span></span></label>'
        );
      })
      .join('');
    list.scrollTop = scroll;
    updateMemberCount(root);
  }

  function selectVisible(root) {
    visibleAnggota(root).forEach(function (a) {
      selectedAnggotaIds.add(Number(a.id));
    });
    renderAnggotaList(root);
  }

  function clearMembers(root) {
    selectedAnggotaIds.clear();
    renderAnggotaList(root);
  }

  function setExportEnabled(root, on) {
    exportReady = !!on;
    ['#lxCsv', '#lxPrint'].forEach(function (sel) {
      var btn = qs(root, sel);
      if (!btn) return;
      btn.disabled = !on;
      btn.title = on ? '' : 'Terapkan filter dulu';
    });
  }

  function refreshDateState(root) {
    var dariEl = qs(root, '#lxDari');
    var sampaiEl = qs(root, '#lxSampai');
    var dari = dariEl ? dariEl.value : '';
    var sampai = sampaiEl ? sampaiEl.value : '';
    var today = todayISO();
    var msg = '';
    if (dari && sampai && dari > sampai) msg = 'Tanggal awal tidak boleh lebih besar dari tanggal akhir.';
    else if (sampai && sampai > today) msg = 'Tanggal akhir tidak boleh lewat hari ini.';
    var err = qs(root, '#lxDateError');
    if (err) err.textContent = msg;
    if (dariEl) dariEl.classList.toggle('is-invalid', !!msg);
    if (sampaiEl) sampaiEl.classList.toggle('is-invalid', !!msg);
    var apply = qs(root, '#lxTerapkan');
    if (apply) apply.disabled = !!msg || !dari || !sampai;
    return !msg && !!dari && !!sampai;
  }

  function applyPreset(root, name) {
    var parts = todayISO().split('-');
    var today = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    var from;
    var to = today;
    if (name === 'bulan-ini') {
      from = new Date(today.getFullYear(), today.getMonth(), 1);
    } else if (name === 'bulan-lalu') {
      from = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      to = new Date(today.getFullYear(), today.getMonth(), 0);
    } else if (name === '30-hari') {
      from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 29);
    } else if (name === 'tahun-ini') {
      from = new Date(today.getFullYear(), 0, 1);
    } else {
      return;
    }
    qs(root, '#lxDari').value = formatLocalDate(from);
    qs(root, '#lxSampai').value = formatLocalDate(to);
    refreshDateState(root);
    setExportEnabled(root, false);
  }

  function validate(root) {
    var dari = qs(root, '#lxDari').value;
    var sampai = qs(root, '#lxSampai').value;
    if (!dari || !sampai) {
      setError(root, 'Tanggal awal dan tanggal akhir wajib diisi.');
      return null;
    }
    if (!refreshDateState(root)) {
      setError(root, '');
      return null;
    }
    var ids = selectedIds();
    if (!ids.length) {
      setError(root, 'Pilih minimal satu anggota.');
      return null;
    }
    var includeSimpanan = qs(root, '#lxJenisSimpanan').checked;
    var includePinjaman = qs(root, '#lxJenisPinjaman').checked;
    var includeAngsuran = qs(root, '#lxJenisAngsuran').checked;
    if (!includeSimpanan && !includePinjaman && !includeAngsuran) {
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
      includeAngsuran: includeAngsuran,
      anggota: selectedAnggota(),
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
      client.from('v_angsuran').select('*').order('jatuh_tempo', { ascending: true }).order('no_angsuran', { ascending: true }),
    ]);
    results.forEach(function (r) {
      if (r.error) throw r.error;
    });
    return {
      anggota: results[0].data || [],
      simpanan: results[1].data || [],
      pinjaman: results[2].data || [],
      angsuran: results[3].data || [],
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

    var angsuran = filters.includeAngsuran
      ? (data.angsuran || []).filter(function (a) {
          return idSet[a.id_anggota] && inRange(a.jatuh_tempo, filters.dari, filters.sampai);
        })
      : [];

    var totalSimpanan = simpanan.reduce(function (sum, s) {
      return sum + Number(s.jumlah || 0);
    }, 0);
    var totalDisalurkan = pinjaman.reduce(function (sum, p) {
      return sum + Number(p.jumlah_pinjam || 0);
    }, 0);
    var totalTunggak = filters.includeAngsuran
      ? angsuran
          .filter(function (a) {
            return a.status_bayar === 'Terlambat';
          })
          .reduce(function (sum, a) {
            return sum + Number(a.sisa_tagihan || 0);
          }, 0)
      : pinjaman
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
      angsuran: angsuran,
      totalSimpanan: totalSimpanan,
      totalDisalurkan: totalDisalurkan,
      totalTunggak: totalTunggak,
      empty: !simpanan.length && !pinjaman.length && !angsuran.length,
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
        ' – ' +
        escapeHtml(formatDateId(f.sampai)) +
        '</p>' +
        '<p>Anggota terpilih: ' +
        escapeHtml(names) +
        '</p>';
    }

    var period =
      '<p class="laporan-export__period">Periode: ' +
      escapeHtml(formatDateId(f.dari)) +
      ' – ' +
      escapeHtml(formatDateId(f.sampai)) +
      '</p>';

    if (result.empty) {
      preview.innerHTML = period + '<div class="glass-panel laporan-export__empty">Tidak ada data</div>';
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

    var html = period + '<div class="kpi-grid">' +
      kpiCard('Total simpanan masuk', formatRupiah(result.totalSimpanan), result.simpanan.length + ' transaksi') +
      kpiCard('Pinjaman disalurkan', formatRupiah(result.totalDisalurkan), result.pinjaman.length + ' kontrak') +
      kpiCard('Total tunggakan', formatRupiah(result.totalTunggak), 'Status menunggak') +
      '</div>';

    var angRows = (result.angsuran || [])
      .map(function (a) {
        var statusHtml =
          window.KSP && typeof window.KSP.badgeStatusBayar === 'function'
            ? window.KSP.badgeStatusBayar(a.status_bayar)
            : escapeHtml(a.status_bayar || '—');
        return (
          '<tr><td>' +
          escapeHtml(a.nama_anggota || '—') +
          '</td><td>' +
          escapeHtml(a.no_anggota || '—') +
          '</td><td>PJ-' +
          String(a.id_pinjaman).padStart(4, '0') +
          '</td><td>Ke-' +
          escapeHtml(a.no_angsuran) +
          ' / ' +
          escapeHtml(a.tenor) +
          '</td><td>' +
          formatDateId(a.jatuh_tempo) +
          '</td><td>' +
          formatRupiah(a.jumlah_tagihan) +
          '</td><td>' +
          formatRupiah(a.jumlah_dibayar) +
          '</td><td>' +
          statusHtml +
          '</td></tr>'
        );
      })
      .join('');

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
    if (f.includeAngsuran) {
      html +=
        '<section class="glass-panel table-panel"><div class="chart-panel__head" style="padding: 1rem 1.15rem 0;"><h2 class="chart-panel__title">Daftar Angsuran</h2></div>' +
        '<div class="table-scroll"><table class="data-table"><thead><tr><th>Anggota</th><th>No. Anggota</th><th>Pinjaman</th><th>Angsuran ke</th><th>Jatuh Tempo</th><th>Tagihan</th><th>Dibayar</th><th>Status</th></tr></thead><tbody>' +
        (angRows || '<tr><td colspan="8">Tidak ada data</td></tr>') +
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
    if (f.includeAngsuran) {
      lines.push('');
      lines.push(['DAFTAR ANGSURAN'].map(csvCell).join(','));
      lines.push(['Anggota', 'No. Anggota', 'Pinjaman', 'Angsuran ke', 'Jatuh Tempo', 'Tagihan', 'Dibayar', 'Status'].map(csvCell).join(','));
      (result.angsuran || []).forEach(function (a) {
        lines.push(
          [
            a.nama_anggota || '',
            a.no_anggota || '',
            'PJ-' + String(a.id_pinjaman).padStart(4, '0'),
            a.no_angsuran || '',
            dateKey(a.jatuh_tempo),
            a.jumlah_tagihan || 0,
            a.jumlah_dibayar || 0,
            a.status_bayar || '',
          ]
            .map(csvCell)
            .join(',')
        );
      });
    }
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
    var today = todayISO();
    var dariEl = qs(root, '#lxDari');
    var sampaiEl = qs(root, '#lxSampai');
    dariEl.value = firstOfMonthISO();
    sampaiEl.value = today;
    sampaiEl.max = today;
    renderAnggotaList(root);
    refreshDateState(root);
    setExportEnabled(root, false);

    root.addEventListener('input', function (e) {
      if (e.target.id === 'lxCariAnggota') renderAnggotaList(root);
      if (e.target.id === 'lxDari' || e.target.id === 'lxSampai') {
        refreshDateState(root);
        setExportEnabled(root, false);
      }
    });

    root.addEventListener('change', function (e) {
      var cb = e.target.closest('[data-anggota-id]');
      if (cb) {
        var id = Number(cb.getAttribute('data-anggota-id'));
        if (cb.checked) selectedAnggotaIds.add(id);
        else selectedAnggotaIds.delete(id);
        renderAnggotaList(root);
        setExportEnabled(root, false);
        return;
      }
      if (e.target.id === 'lxJenisSimpanan' || e.target.id === 'lxJenisPinjaman' || e.target.id === 'lxJenisAngsuran') {
        setExportEnabled(root, false);
      }
    });

    root.addEventListener('click', function (e) {
      var preset = e.target.closest('[data-lx-preset]');
      if (preset) {
        applyPreset(root, preset.getAttribute('data-lx-preset'));
        return;
      }
      if (e.target.closest('#lxPilihSemua')) {
        selectVisible(root);
        setExportEnabled(root, false);
        return;
      }
      if (e.target.closest('#lxKosongkan')) {
        clearMembers(root);
        setExportEnabled(root, false);
      }
    });

    qs(root, '#lxTerapkan').addEventListener('click', function () {
      var filters = validate(root);
      if (!filters) return;
      lastResult = buildResult(filters, data);
      renderPreview(root, lastResult);
      if (lastResult.empty) {
        setExportEnabled(root, false);
        showToast('Tidak ada data', 'error');
        return;
      }
      setExportEnabled(root, true);
    });

    qs(root, '#lxCsv').addEventListener('click', function () {
      if (!exportReady || !lastResult || lastResult.empty) {
        showToast('Terapkan filter dulu', 'error');
        return;
      }
      downloadCsv(lastResult);
    });

    qs(root, '#lxPrint').addEventListener('click', function () {
      if (!exportReady || !lastResult || lastResult.empty) {
        showToast('Terapkan filter dulu', 'error');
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
      selectedAnggotaIds = new Set(
        anggotaCache.map(function (a) {
          return Number(a.id);
        })
      );
      bind(root, data);
    } catch (err) {
      setError(root, (err && err.message) || 'Gagal memuat data laporan.');
      showToast((err && err.message) || 'Gagal memuat data laporan.', 'error');
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
