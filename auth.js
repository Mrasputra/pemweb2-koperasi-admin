/**
 * Auth + route guard (UX). Keamanan data tetap di RLS Supabase.
 */
(function () {
  'use strict';

  var ROLE_HOME = {
    staff: 'dashboard.html',
    ketua: 'ketua.html',
    anggota: 'anggota-dashboard.html',
  };

  var ROLE_PAGES = {
    staff: [
      'dashboard',
      'anggota',
      'form-anggota',
      'simpanan',
      'pinjaman',
      'pinjaman-detail',
      'jatuh-tempo',
      'laporan',
      'layout',
      'pengajuan',
      'users',
    ],
    ketua: ['ketua'],
    anggota: ['anggota-dashboard', 'anggota-rekening', 'anggota-profil'],
  };

  var ROLE_LABEL = {
    staff: 'Staff',
    ketua: 'Ketua',
    anggota: 'Anggota',
  };

  function currentPage() {
    var seg = (window.location.pathname.replace(/\/+$/, '').split('/').pop() || '').trim();
    seg = seg.replace(/\.html$/i, '');
    return seg || 'index';
  }
  window.currentPage = currentPage;

  function createClient() {
    if (window.kspClient) return window.kspClient;
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      console.error('Supabase SDK belum termuat.');
      return null;
    }
    if (!SUPABASE_URL || SUPABASE_URL.indexOf('YOUR_') !== -1 || !SUPABASE_ANON_KEY || SUPABASE_ANON_KEY.indexOf('YOUR_') !== -1) {
      console.error('Isi SUPABASE_URL dan SUPABASE_ANON_KEY di supabase-config.js');
    }
    window.kspClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    return window.kspClient;
  }

  function homeFor(role) {
    return ROLE_HOME[role] || 'login.html';
  }

  async function getSession() {
    var client = createClient();
    if (!client) return null;
    var result = await client.auth.getSession();
    if (result.error) throw result.error;
    return result.data.session || null;
  }

  async function loadProfile(userId) {
    var client = createClient();
    var result = await client.from('profiles').select('id, role, nama, status').eq('id', userId).maybeSingle();
    if (result.error) throw result.error;
    return result.data;
  }

  function fillUserHeader(profile) {
    var name = (profile && profile.nama) || 'Pengguna';
    var role = (profile && profile.role) || '';
    document.querySelectorAll('.user-chip__name').forEach(function (el) {
      el.textContent = name;
    });
    document.querySelectorAll('.user-chip__role').forEach(function (el) {
      el.textContent = ROLE_LABEL[role] || role;
    });
    document.querySelectorAll('.user-chip__avatar').forEach(function (el) {
      el.textContent = name
        .split(/\s+/)
        .slice(0, 2)
        .map(function (w) {
          return w[0];
        })
        .join('')
        .toUpperCase();
    });
  }

  function clearSessionCache() {
    try {
      Object.keys(sessionStorage).forEach(function (k) {
        if (k.indexOf('ksp_cache_v1_') === 0) sessionStorage.removeItem(k);
      });
    } catch (_) {
      /* abaikan */
    }
  }

  function bindLogout() {
    document.querySelectorAll('.js-logout').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        clearSessionCache();
        var client = createClient();
        if (!client) {
          window.location.href = 'index.html';
          return;
        }
        client.auth.signOut().finally(function () {
          window.location.href = 'index.html';
        });
      });
    });
  }

  function mapAuthError(err) {
    var msg = (err && (err.message || err.error_description)) || 'Login gagal.';
    if (/invalid login credentials/i.test(msg)) return 'Email atau kata sandi salah.';
    if (/email not confirmed/i.test(msg)) return 'Email belum dikonfirmasi.';
    if (/Failed to fetch|NetworkError|fetch/i.test(msg)) return 'Tidak dapat terhubung ke server. Periksa koneksi atau konfigurasi Supabase.';
    if (/Invalid API key|JWT/i.test(msg)) return 'Kunci API Supabase tidak valid. Isi supabase-config.js.';
    return msg;
  }

  function bindPasswordToggle() {
    document.querySelectorAll('.password-toggle[data-password-target]').forEach(function (btn) {
      var input = document.getElementById(btn.getAttribute('data-password-target'));
      if (!input) return;
      var iconShow = btn.querySelector('.password-toggle__icon--show');
      var iconHide = btn.querySelector('.password-toggle__icon--hide');

      btn.addEventListener('click', function () {
        var reveal = input.type === 'password';
        input.type = reveal ? 'text' : 'password';
        btn.setAttribute('aria-label', reveal ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
        btn.setAttribute('aria-pressed', reveal ? 'true' : 'false');
        if (iconShow) iconShow.hidden = reveal;
        if (iconHide) iconHide.hidden = !reveal;
      });
    });
  }

  function profileStatusError(profile) {
    if (!profile) return null;
    if (profile.status === 'pending') return 'Akun Anda masih menunggu persetujuan pengurus.';
    if (profile.status === 'inactive') return 'Akun Anda sedang dinonaktifkan. Hubungi pengurus.';
    return null;
  }

  function isEmail(str) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str);
  }

  function resetSubmitButton(id, label) {
    var btn = document.getElementById(id);
    if (!btn) return;
    btn.disabled = false;
    btn.classList.remove('is-loading');
    btn.textContent = label;
  }

  function clearAuthFeedback() {
    ['loginError', 'loginNotice', 'registerError', 'registerNotice'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.hidden = true;
        el.textContent = '';
      }
    });
    resetSubmitButton('loginSubmit', 'Masuk');
    resetSubmitButton('registerSubmit', 'Daftar');
  }

  function setAuthTab(which) {
    var loginTab = document.getElementById('tabLogin');
    var registerTab = document.getElementById('tabRegister');
    var loginForm = document.getElementById('loginForm');
    var registerForm = document.getElementById('registerForm');
    var isLogin = which !== 'register';
    if (loginTab) {
      loginTab.classList.toggle('is-active', isLogin);
      loginTab.setAttribute('aria-selected', isLogin ? 'true' : 'false');
    }
    if (registerTab) {
      registerTab.classList.toggle('is-active', !isLogin);
      registerTab.setAttribute('aria-selected', isLogin ? 'false' : 'true');
    }
    if (loginForm) loginForm.hidden = !isLogin;
    if (registerForm) registerForm.hidden = isLogin;
    clearAuthFeedback();
  }

  function bindAuthTabs() {
    document.querySelectorAll('[data-auth-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setAuthTab(btn.getAttribute('data-auth-tab'));
      });
    });
    document.querySelectorAll('[data-auth-goto]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setAuthTab(btn.getAttribute('data-auth-goto'));
      });
    });
  }

  function bindRegisterForm(client) {
    var form = document.getElementById('registerForm');
    if (!form) return;
    var errorEl = document.getElementById('registerError');
    var noticeEl = document.getElementById('registerNotice');
    var btn = document.getElementById('registerSubmit');

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var nama = document.getElementById('regNama').value.trim();
      var email = document.getElementById('regEmail').value.trim();
      var password = document.getElementById('regPassword').value;
      var confirm = document.getElementById('regConfirm').value;
      errorEl.hidden = true;
      errorEl.textContent = '';
      if (noticeEl) noticeEl.hidden = true;

      var fail = function (msg) {
        errorEl.hidden = false;
        errorEl.textContent = msg;
      };
      if (!nama || !email || !password || !confirm) return fail('Semua field wajib diisi.');
      if (nama.length < 3) return fail('Nama minimal 3 karakter.');
      if (!isEmail(email)) return fail('Format email tidak valid.');
      if (password.length < 8) return fail('Password minimal 8 karakter.');
      if (password !== confirm) return fail('Konfirmasi password tidak sama.');

      btn.disabled = true;
      btn.classList.add('is-loading');
      var original = btn.textContent;
      btn.textContent = 'Mendaftar...';
      try {
        var res = await client.auth.signUp({
          email: email,
          password: password,
          options: { data: { nama: nama } },
        });
        if (res.error) throw res.error;
        var user = res.data && res.data.user;
        if (user && Array.isArray(user.identities) && user.identities.length === 0) {
          throw new Error('Email sudah terdaftar. Silakan masuk.');
        }
        if (res.data && res.data.session) {
          await client.auth.signOut();
        }
        form.reset();
        setAuthTab('login');
        var loginNoticeEl = document.getElementById('loginNotice');
        if (loginNoticeEl) {
          loginNoticeEl.hidden = false;
          loginNoticeEl.textContent = 'Pendaftaran berhasil. Akun Anda menunggu persetujuan pengurus.';
        }
      } catch (err) {
        fail(mapAuthError(err));
      } finally {
        btn.disabled = false;
        btn.classList.remove('is-loading');
        btn.textContent = original;
      }
    });
  }

  async function redirectIfActiveSession(client) {
    var session = await getSession();
    if (!session || !session.user) return;
    var profile = await loadProfile(session.user.id);
    var statusErr = profileStatusError(profile);
    if (statusErr) {
      await client.auth.signOut();
      return;
    }
    if (profile && profile.role) {
      window.location.replace(homeFor(profile.role));
    }
  }

  async function handleLoginPage() {
    var form = document.getElementById('loginForm');
    bindAuthTabs();
    if (window.location.hash === '#daftar') setAuthTab('register');
    window.addEventListener('hashchange', function () {
      if (window.location.hash === '#daftar') setAuthTab('register');
    });
    var client = createClient();
    if (client) bindRegisterForm(client);
    bindPasswordToggle();

    try {
      if (client) await redirectIfActiveSession(client);
    } catch (e) {
      /* tetap di form login */
    }
    if (!form) return;

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var email = document.getElementById('loginEmail').value.trim();
      var password = document.getElementById('loginPassword').value;
      var errorEl = document.getElementById('loginError');
      var btn = document.getElementById('loginSubmit');
      errorEl.hidden = true;
      errorEl.textContent = '';

      if (!email || !password) {
        errorEl.hidden = false;
        errorEl.textContent = 'Email dan kata sandi wajib diisi.';
        return;
      }

      btn.disabled = true;
      btn.classList.add('is-loading');
      var original = btn.textContent;
      btn.textContent = 'Masuk...';

      try {
        var client = createClient();
        if (!client) throw new Error('SDK Supabase tidak tersedia.');
        var authRes = await client.auth.signInWithPassword({ email: email, password: password });
        if (authRes.error) throw authRes.error;
        var user = authRes.data.user;
        if (!user) throw new Error('Sesi login tidak terbentuk.');
        var profile = await loadProfile(user.id);
        var statusErr = profileStatusError(profile);
        if (statusErr) {
          await client.auth.signOut();
          throw new Error(statusErr);
        }
        if (!profile || !profile.role) {
          await client.auth.signOut();
          throw new Error('Akun belum punya role di tabel profiles. Hubungi pengurus.');
        }
        window.location.replace(homeFor(profile.role));
      } catch (err) {
        errorEl.hidden = false;
        errorEl.textContent = mapAuthError(err);
        btn.disabled = false;
        btn.classList.remove('is-loading');
        btn.textContent = original;
      }
    });
  }

  async function guardApp() {
    var page = currentPage();
    var session = await getSession();
    if (!session || !session.user) {
      window.location.replace('login.html');
      return null;
    }
    var profile = await loadProfile(session.user.id);
    var statusErr = profileStatusError(profile);
    if (statusErr || !profile || !profile.role) {
      await createClient().auth.signOut();
      window.location.replace('login.html');
      return null;
    }
    var allowed = ROLE_PAGES[profile.role] || [];
    if (allowed.indexOf(page) === -1) {
      window.location.replace(homeFor(profile.role));
      return null;
    }
    window.kspProfile = profile;
    window.kspUserId = session.user.id;
    fillUserHeader(profile);
    bindLogout();
    return profile;
  }

  window.kspAuthReady = (async function () {
    createClient();
    bindLogout();
    var page = currentPage();
    if (page === 'login') {
      await handleLoginPage();
      return null;
    }
    if (page === 'index') return null;
    try {
      return await guardApp();
    } catch (err) {
      console.error(err);
      window.location.replace('login.html');
      return null;
    }
  })();
})();
