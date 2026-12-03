/**
 * Interaktivitas landing page publik KSP Amanah Digital:
 * - Menu hamburger mobile (aria-expanded, tutup dengan Esc & klik tautan)
 * - Smooth scroll anchor dengan offset tinggi navbar
 * - Deteksi opsional sesi Supabase aktif untuk tombol "Buka Dashboard"
 */
(function () {
  'use strict';

  var ROLE_HOME = {
    staff: 'dashboard.html',
    ketua: 'ketua.html',
    anggota: 'anggota-dashboard.html',
  };

  function initMobileMenu() {
    var btn = document.getElementById('landMenuBtn');
    var menu = document.getElementById('landMobileMenu');
    if (!btn || !menu) return;

    function setOpen(open) {
      menu.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.setAttribute('aria-label', open ? 'Tutup menu navigasi' : 'Buka menu navigasi');
    }

    btn.addEventListener('click', function () {
      setOpen(menu.hidden);
    });

    menu.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        setOpen(false);
      });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menu.hidden) {
        setOpen(false);
        btn.focus();
      }
    });

    document.addEventListener('click', function (e) {
      if (menu.hidden) return;
      var header = document.querySelector('.land-header');
      if (header && !header.contains(e.target)) {
        setOpen(false);
      }
    });
  }

  function initSmoothScroll() {
    var prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var header = document.querySelector('.land-header');

    document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
      anchor.addEventListener('click', function (e) {
        var hash = anchor.getAttribute('href');
        if (!hash || hash === '#') return;
        var target = document.querySelector(hash);
        if (!target) return;
        e.preventDefault();
        var navHeight = header ? header.getBoundingClientRect().height : 0;
        var top = target.getBoundingClientRect().top + window.scrollY - navHeight - 12;
        window.scrollTo({
          top: Math.max(0, top),
          behavior: prefersReduced ? 'auto' : 'smooth',
        });
        if (window.history && typeof window.history.replaceState === 'function') {
          window.history.replaceState(null, '', hash);
        }
      });
    });
  }

  function showDashboardButton(targetUrl) {
    var desktopWrap = document.getElementById('landAuthActions');
    if (desktopWrap) {
      desktopWrap.innerHTML =
        '<a href="' + targetUrl + '" class="btn btn--primary btn--sm">Buka Dashboard</a>';
    }
    var mobileWrap = document.getElementById('landMobileAuthActions');
    if (mobileWrap) {
      mobileWrap.innerHTML =
        '<a href="' + targetUrl + '" class="btn btn--primary btn--block">Buka Dashboard</a>';
    }
  }

  async function syncNavbarSession() {
    try {
      if (!window.supabase || typeof window.supabase.createClient !== 'function') return;
      if (typeof SUPABASE_URL !== 'string' || typeof SUPABASE_ANON_KEY !== 'string') return;
      if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return;

      var client = window.kspClient || window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      var sessionRes = await client.auth.getSession();
      if (!sessionRes || sessionRes.error) return;
      var session = sessionRes.data && sessionRes.data.session;
      if (!session || !session.user) return;

      var profileRes = await client
        .from('profiles')
        .select('role, status')
        .eq('id', session.user.id)
        .maybeSingle();
      if (!profileRes || profileRes.error || !profileRes.data) return;

      var profile = profileRes.data;
      if (profile.status !== 'active') return;
      var target = ROLE_HOME[profile.role];
      if (target) showDashboardButton(target);
    } catch (_) {
      /* Halaman publik: biarkan tombol Masuk / Daftar tetap tampil secara diam-diam */
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    initMobileMenu();
    initSmoothScroll();
    syncNavbarSession();
  });
})();
