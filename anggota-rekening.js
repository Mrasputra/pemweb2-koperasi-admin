/**
 * Halaman Rekening Saya (portal anggota).
 * Menampilkan ringkasan saldo, mutasi simpanan, pembayaran angsuran, dan cetak rekening koran.
 */
(function () {
  'use strict';

  var mine = null;
  var myAngsuran = [];

  function qs(sel) {
    return document.querySelector(sel);
  }

  function escapeHtml(s) {
    if (window.KSP && typeof window.KSP.escapeHtml === 'function') {
      return window.KSP.escapeHtml(s);
    }
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatRupiah(n) {
    return window.KSP.formatRupiah(n);
  }

  function formatDateId(iso) {
    return window.KSP.formatDateId(iso);
  }

  function localDateKey(val) {
    return window.KSP.localDateKey(val);
  }

  function isApprovedSimpanan(s) {
    return !s.status || s.status === 'Disetujui';
  }

  function isPinjamanAktif(p) {
    return p.status === 'Lancar' || p.status === 'Menunggak';
  }

  function validatePeriod() {
    var dariEl = qs('#rekDari');
    var sampaiEl = qs('#rekSampai');
    var errEl = qs('#rekFilterError');
    var applyBtn = qs('#rekTerapkan');
    var dari = dariEl ? dariEl.value : '';
    var sampai = sampaiEl ? sampaiEl.value : '';
    var msg = '';
    if (!dari || !sampai) {
      msg = 'Tanggal awal dan tanggal akhir wajib diisi.';
    } else if (dari > sampai) {
      msg = 'Tanggal awal harus sebelum atau sama dengan tanggal akhir.';
    }
    if (errEl) errEl.textContent = msg;
    if (dariEl) dariEl.classList.toggle('is-invalid', !!msg);
    if (sampaiEl) sampaiEl.classList.toggle('is-invalid', !!msg);
    if (applyBtn) applyBtn.disabled = !!msg;
    return msg ? null : { dari: dari, sampai: sampai };
  }

  function renderSummary(simpananApproved, pinjaman) {
    var kpiEl = qs('#rekRingkasanKpi');
    if (!kpiEl) return;
    var sumJenis = function (jenis) {
      return simpananApproved.reduce(function (s, x) {
        return x.jenis === jenis ? s + Number(x.jumlah || 0) : s;
      }, 0);
    };
    var totalSimpan = simpananApproved.reduce(function (s, x) {
      return s + Number(x.jumlah || 0);
    }, 0);
    var aktif = pinjaman.filter(isPinjamanAktif);
    var totalPinjamanAktif = aktif.reduce(function (s, p) {
      return s + Number(p.jumlah_pinjam || 0);
    }, 0);
    var sisaPinjaman = aktif.reduce(function (s, p) {
      return s + Number(p.sisa_angsuran || 0);
    }, 0);
    var unpaid = myAngsuran
      .filter(function (r) {
        return Number(r.sisa_tagihan || 0) > 0;
      })
      .sort(function (a, b) {
        return String(a.jatuh_tempo || '').localeCompare(String(b.jatuh_tempo || '')) || Number(a.no_angsuran || 0) - Number(b.no_angsuran || 0);
      });
    var nextBill = unpaid[0] || null;
    var tagihanValue = nextBill ? formatRupiah(nextBill.sisa_tagihan) : 'Tidak ada tagihan';
    var tagihanSub = nextBill
      ? formatDateId(nextBill.jatuh_tempo) + ' · ' + window.KSP.labelJatuhTempo(nextBill.jatuh_tempo)
      : 'Seluruh tagihan telah lunas';

    kpiEl.innerHTML =
      '<article class="glass-panel kpi-card"><div class="kpi-card__label">Total Simpanan (Disetujui)</div>' +
      '<div class="kpi-card__value">' + formatRupiah(totalSimpan) + '</div>' +
      '<div class="kpi-card__sub">Pokok ' + formatRupiah(sumJenis('Pokok')) + ' · Wajib ' + formatRupiah(sumJenis('Wajib')) + ' · Sukarela ' + formatRupiah(sumJenis('Sukarela')) + '</div></article>' +
      '<article class="glass-panel kpi-card"><div class="kpi-card__label">Pinjaman Aktif</div>' +
      '<div class="kpi-card__value">' + formatRupiah(totalPinjamanAktif) + '</div>' +
      '<div class="kpi-card__sub">' + aktif.length + ' pinjaman aktif</div></article>' +
      '<article class="glass-panel kpi-card"><div class="kpi-card__label">Sisa Pinjaman</div>' +
      '<div class="kpi-card__value">' + formatRupiah(sisaPinjaman) + '</div>' +
      '<div class="kpi-card__sub">Total sisa angsuran berjalan</div></article>' +
      '<article class="glass-panel kpi-card"><div class="kpi-card__label">Tagihan Terdekat</div>' +
      '<div class="kpi-card__value">' + escapeHtml(tagihanValue) + '</div>' +
      '<div class="kpi-card__sub">' + escapeHtml(tagihanSub) + '</div></article>';
  }

  function renderStatement() {
    var period = validatePeriod();
    if (!period || !mine) return;
    var dari = period.dari;
    var sampai = period.sampai;

    var simpananApproved = window.KSP.getData('simpanan').filter(function (s) {
      return Number(s.id_anggota) === Number(mine.id) && isApprovedSimpanan(s);
    });
    var pinjaman = window.KSP.getData('pinjaman').filter(function (p) {
      return Number(p.id_anggota) === Number(mine.id);
    });

    renderSummary(simpananApproved, pinjaman);

    var periodeLabel = qs('#rekPeriodeLabel');
    if (periodeLabel) {
      periodeLabel.textContent = 'Periode ' + formatDateId(dari) + ' – ' + formatDateId(sampai);
    }

    var printHead = qs('#rekPrintHead');
    if (printHead) {
      var waktuCetak = new Date().toLocaleString('id-ID', {
        timeZone: 'Asia/Jakarta',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      printHead.innerHTML =
        '<div class="rekening-print-head__kop">KSP Amanah Digital</div>' +
        '<div class="rekening-print-head__title">REKENING KORAN ANGGOTA</div>' +
        '<div class="rekening-print-head__meta">' +
        '<div><strong>Nama:</strong> ' + escapeHtml(mine.nama || '—') + '</div>' +
        '<div><strong>No. Anggota:</strong> ' + escapeHtml(mine.no_anggota || '—') + '</div>' +
        '<div><strong>Periode:</strong> ' + escapeHtml(formatDateId(dari) + ' – ' + formatDateId(sampai)) + '</div>' +
        '<div><strong>Tanggal Cetak:</strong> ' + escapeHtml(waktuCetak + ' WIB') + '</div>' +
        '</div>';
    }

    var saldoAwal = simpananApproved
      .filter(function (s) {
        var key = localDateKey(s.tanggal);
        return key && key < dari;
      })
      .reduce(function (sum, s) {
        return sum + Number(s.jumlah || 0);
      }, 0);

    var mutasi = simpananApproved
      .filter(function (s) {
        var key = localDateKey(s.tanggal);
        return key && key >= dari && key <= sampai;
      })
      .sort(function (a, b) {
        return localDateKey(a.tanggal).localeCompare(localDateKey(b.tanggal)) || Number(a.id || 0) - Number(b.id || 0);
      });

    var running = saldoAwal;
    var simRowsHtml =
      '<tr><td>—</td><td><strong>Saldo awal</strong> (sebelum ' +
      escapeHtml(formatDateId(dari)) +
      ')</td><td>—</td><td><strong>' +
      formatRupiah(saldoAwal) +
      '</strong></td></tr>';

    if (mutasi.length) {
      simRowsHtml += mutasi
        .map(function (s) {
          var amt = Number(s.jumlah || 0);
          running += amt;
          return (
            '<tr><td>' +
            formatDateId(s.tanggal) +
            '</td><td>Simpanan ' +
            escapeHtml(s.jenis || '—') +
            '</td><td style="color:var(--success-ink);font-weight:600">' +
            formatRupiah(amt) +
            '</td><td>' +
            formatRupiah(running) +
            '</td></tr>'
          );
        })
        .join('');
    } else {
      simRowsHtml += '<tr><td colspan="4">Tidak ada mutasi simpanan pada periode ini.</td></tr>';
    }

    var simBody = qs('#rekMutasiSimpananBody');
    if (simBody) simBody.innerHTML = simRowsHtml;

    var payments = myAngsuran
      .filter(function (r) {
        if (Number(r.jumlah_dibayar || 0) <= 0) return false;
        var tgl = localDateKey(r.tgl_bayar);
        return tgl && tgl >= dari && tgl <= sampai;
      })
      .sort(function (a, b) {
        return (
          localDateKey(a.tgl_bayar).localeCompare(localDateKey(b.tgl_bayar)) ||
          Number(a.id_pinjaman || 0) - Number(b.id_pinjaman || 0) ||
          Number(a.no_angsuran || 0) - Number(b.no_angsuran || 0)
        );
      });

    var payBody = qs('#rekPembayaranBody');
    if (payBody) {
      payBody.innerHTML = payments.length
        ? payments
            .map(function (r) {
              return (
                '<tr><td>' +
                formatDateId(r.tgl_bayar) +
                '</td><td>PJ-' +
                String(r.id_pinjaman).padStart(4, '0') +
                '</td><td>Ke-' +
                r.no_angsuran +
                ' dari ' +
                r.tenor +
                '</td><td>' +
                formatRupiah(r.jumlah_dibayar) +
                '</td><td>' +
                window.KSP.badgeStatusBayar(r.status_bayar) +
                '</td></tr>'
              );
            })
            .join('')
        : '<tr><td colspan="5">Belum ada pembayaran angsuran pada periode ini.</td></tr>';
    }
  }

  async function init() {
    var loadingEl = qs('#rekLoading');
    var unlinkedEl = qs('#rekUnlinked');
    var contentEl = qs('#rekContent');
    var printBtn = qs('#btnCetakRekening');

    try {
      if (window.kspAuthReady) await window.kspAuthReady;
      if (window.KSP && window.KSP.ready) await window.KSP.ready;
    } catch (e) {
      if (loadingEl) loadingEl.hidden = true;
      return;
    }

    if (!window.kspProfile || window.kspProfile.role !== 'anggota' || !window.kspUserId) {
      window.location.replace('login.html');
      return;
    }

    try {
      mine = await window.KSP.loadMyAnggota();
      if (mine) {
        myAngsuran = await window.KSP.fetchAngsuran({ idAnggota: mine.id, orderBy: 'jatuh_tempo' });
      }
    } catch (err) {
      window.KSP.showToast((err && err.message) || 'Gagal memuat data rekening.', 'error');
    }

    if (loadingEl) loadingEl.hidden = true;
    if (!mine) {
      if (unlinkedEl) unlinkedEl.hidden = false;
      if (contentEl) contentEl.hidden = true;
      if (printBtn) printBtn.disabled = true;
      return;
    }

    if (unlinkedEl) unlinkedEl.hidden = true;
    if (contentEl) contentEl.hidden = false;
    if (printBtn) printBtn.disabled = false;

    var metaEl = qs('#rekMeta');
    if (metaEl) metaEl.textContent = (mine.nama || '—') + ' · ' + (mine.no_anggota || '—');

    var today = window.KSP.todayWIB();
    var janFirst = today.slice(0, 4) + '-01-01';
    var dariEl = qs('#rekDari');
    var sampaiEl = qs('#rekSampai');
    if (dariEl) dariEl.value = janFirst;
    if (sampaiEl) {
      sampaiEl.value = today;
      sampaiEl.max = today;
    }

    dariEl?.addEventListener('input', validatePeriod);
    sampaiEl?.addEventListener('input', validatePeriod);
    qs('#rekTerapkan')?.addEventListener('click', renderStatement);
    printBtn?.addEventListener('click', function () {
      window.print();
    });

    renderStatement();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
