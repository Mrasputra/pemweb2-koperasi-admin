/**
 * Komponen Sidebar Bersama untuk seluruh halaman Staff/Admin KSP Amanah Digital.
 * Dirender sinkron (tanpa fetch eksternal) agar kompatibel dengan file:// dan bebas kedipan.
 */
(function () {
  'use strict';

  function renderStaffSidebar() {
    var aside = document.getElementById('sidebar');
    if (!aside) return;

    var page =
      (document.body && document.body.dataset && document.body.dataset.page) ||
      (typeof window.currentPage === 'function' ? window.currentPage() : '');
    var navKey = page === 'pinjaman-detail' ? 'pinjaman' : page === 'form-anggota' ? 'anggota' : page;

    aside.setAttribute('aria-label', 'Navigasi utama');
    aside.innerHTML =
      '<div class="sidebar__brand">' +
      '  <div class="sidebar__logo" aria-hidden="true">' +
      '    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
      '      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>' +
      '      <polyline points="9 22 9 12 15 12 15 22"/>' +
      '    </svg>' +
      '  </div>' +
      '  <div>' +
      '    <div class="sidebar__title">KSP Amanah Digital</div>' +
      '    <div class="sidebar__subtitle">Sistem Informasi Koperasi</div>' +
      '  </div>' +
      '</div>' +
      '<div class="sidebar__cta">' +
      '  <a href="simpanan.html" class="btn btn--primary btn--block">' +
      '    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>' +
      '    Tambah Transaksi' +
      '  </a>' +
      '</div>' +
      '<nav class="nav" aria-label="Menu">' +
      '  <a href="dashboard.html" class="nav__link" data-nav="dashboard">' +
      '    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg>' +
      '    Dashboard' +
      '  </a>' +
      '  <div class="nav__group" data-nav-group="data-master">' +
      '    <button type="button" class="nav__group-toggle" aria-expanded="false">' +
      '      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>' +
      '      Data Master' +
      '      <svg class="nav__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>' +
      '    </button>' +
      '    <div class="nav__sub"><div class="nav__sub-inner">' +
      '      <a href="anggota.html" class="nav__sublink" data-nav="anggota">Data Anggota <span class="nav__count" id="navAnggotaCount">—</span></a>' +
      '      <a href="users.html" class="nav__sublink" data-nav="users">User &amp; Role</a>' +
      '    </div></div>' +
      '  </div>' +
      '  <div class="nav__group" data-nav-group="transaksi">' +
      '    <button type="button" class="nav__group-toggle" aria-expanded="false">' +
      '      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>' +
      '      Transaksi' +
      '      <svg class="nav__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>' +
      '    </button>' +
      '    <div class="nav__sub"><div class="nav__sub-inner">' +
      '      <a href="simpanan.html" class="nav__sublink" data-nav="simpanan">Simpanan</a>' +
      '      <a href="pinjaman.html" class="nav__sublink" data-nav="pinjaman">Pinjaman</a>' +
      '      <a href="jatuh-tempo.html" class="nav__sublink" data-nav="jatuh-tempo">Jatuh Tempo</a>' +
      '    </div></div>' +
      '  </div>' +
      '  <a href="pengajuan.html" class="nav__link" data-nav="pengajuan">' +
      '    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>' +
      '    Pengajuan' +
      '    <span class="nav__badge" id="navPengajuanCount">0</span>' +
      '  </a>' +
      '  <div class="nav__group" data-nav-group="laporan">' +
      '    <button type="button" class="nav__group-toggle" aria-expanded="false">' +
      '      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>' +
      '      Laporan' +
      '      <span class="nav__badge">Bulanan</span>' +
      '      <svg class="nav__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>' +
      '    </button>' +
      '    <div class="nav__sub"><div class="nav__sub-inner">' +
      '      <a href="laporan.html" class="nav__sublink" data-nav="laporan">Rekap Bulanan</a>' +
      '    </div></div>' +
      '  </div>' +
      '</nav>' +
      '<div class="sidebar__footer">' +
      '  <div class="session-card"><span class="session-card__dot" aria-hidden="true"></span>Sesi Aktif (Online)</div>' +
      '  <a href="index.html" class="sidebar__footer-link sidebar__footer-link--danger js-logout">' +
      '    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>' +
      '    Keluar' +
      '  </a>' +
      '</div>';

    if (navKey) {
      var active = aside.querySelector('[data-nav="' + navKey + '"]');
      if (active) {
        active.classList.add('is-active');
        var group = active.closest('.nav__group');
        if (group) {
          group.classList.add('is-open');
          var toggle = group.querySelector('.nav__group-toggle');
          if (toggle) toggle.setAttribute('aria-expanded', 'true');
        }
      }
    }
  }

  if (document.getElementById('sidebar')) {
    renderStaffSidebar();
  } else {
    document.addEventListener('DOMContentLoaded', renderStaffSidebar);
  }
})();
