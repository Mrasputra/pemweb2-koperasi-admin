/**
 * Halaman User & Role (staff) — seluruh operasi admin lewat Edge Function.
 */
(function () {
  'use strict';

  var users = [];
  var state = { page: 1, perPage: 8, search: '', role: '', status: '' };
  var editingId = null;

  var ROLE_LABEL = { staff: 'Staff', ketua: 'Ketua', anggota: 'Anggota' };
  var ROLE_BADGE = { staff: 'cyan', ketua: 'warning', anggota: 'muted' };
  var STATUS_LABEL = { pending: 'Pending', active: 'Aktif', inactive: 'Nonaktif' };
  var STATUS_BADGE = { pending: 'warning', active: 'success', inactive: 'muted' };

  function db() {
    return window.kspClient;
  }

  function qs(sel) {
    return document.querySelector(sel);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(message, type) {
    if (window.KSP && typeof window.KSP.showToast === 'function') {
      window.KSP.showToast(message, type);
      return;
    }
    window.alert(message);
  }

  function openConfirm(title, text, okLabel) {
    if (window.KSP && typeof window.KSP.openConfirm === 'function') {
      return window.KSP.openConfirm(title, text, okLabel);
    }
    return Promise.resolve(window.confirm(text || title));
  }

  function formatDate(iso) {
    if (window.KSP && typeof window.KSP.formatDateId === 'function') {
      return window.KSP.formatDateId(iso);
    }
    if (!iso) return '—';
    var d = new Date(iso);
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function isEmail(str) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str);
  }

  async function callApi(body) {
    var res = await db().functions.invoke('admin-user-management', { body: body });
    if (res.error) {
      var msg = (res.error && res.error.message) || 'Permintaan ke server gagal.';
      try {
        if (res.error.context && typeof res.error.context.json === 'function') {
          var j = await res.error.context.json();
          if (j && j.error) msg = j.error;
        }
      } catch (_) {
        /* abaikan */
      }
      throw new Error(msg);
    }
    return res.data;
  }

  function badge(text, cls) {
    return '<span class="badge badge--' + cls + '">' + escapeHtml(text) + '</span>';
  }

  function roleBadge(role) {
    return badge(ROLE_LABEL[role] || role || '—', ROLE_BADGE[role] || 'muted');
  }

  function statusBadge(status) {
    return badge(STATUS_LABEL[status] || status || '—', STATUS_BADGE[status] || 'muted');
  }

  function filteredUsers() {
    var q = state.search.trim().toLowerCase();
    return users.filter(function (u) {
      var matchSearch =
        !q ||
        String(u.nama || '').toLowerCase().indexOf(q) !== -1 ||
        String(u.email || '').toLowerCase().indexOf(q) !== -1;
      var matchRole = !state.role || u.role === state.role;
      var matchStatus = !state.status || u.status === state.status;
      return matchSearch && matchRole && matchStatus;
    });
  }

  function renderKpi() {
    var el = qs('#usersKpi');
    if (!el) return;
    var total = users.length;
    var aktif = users.filter(function (u) { return u.status === 'active'; }).length;
    var pending = users.filter(function (u) { return u.status === 'pending'; }).length;
    var nonaktif = users.filter(function (u) { return u.status === 'inactive'; }).length;
    function card(label, value, sub, iconCls) {
      return (
        '<article class="glass-panel kpi-card"><div class="kpi-card__label">' + label + '</div>' +
        '<div class="kpi-card__value">' + value + '</div>' +
        '<div class="kpi-card__sub">' + sub + '</div>' +
        '<div class="kpi-card__icon ' + iconCls + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></div></article>'
      );
    }
    el.innerHTML =
      card('Total Pengguna', total, 'Seluruh akun terdaftar', 'kpi-card__icon--cyan') +
      card('Pengguna Aktif', aktif, 'Bisa login ke sistem', 'kpi-card__icon--green') +
      card('Menunggu Persetujuan', pending, 'Pendaftaran baru', 'kpi-card__icon--gold') +
      card('Pengguna Nonaktif', nonaktif, 'Akses dibatasi', 'kpi-card__icon--red');
  }

  function actionButtons(u) {
    var html = '';
    var isSelf = window.kspUserId && String(u.id) === String(window.kspUserId);
    if (u.status === 'pending') {
      html += '<button type="button" class="btn btn--primary btn--sm" data-action="approve" data-id="' + u.id + '">Setujui</button>';
    }
    if (!isSelf) {
      if (u.status === 'active') {
        html += '<button type="button" class="btn btn--danger btn--sm" data-action="deactivate" data-id="' + u.id + '">Nonaktifkan</button>';
      } else if (u.status === 'inactive') {
        html += '<button type="button" class="btn btn--outline btn--sm" data-action="activate" data-id="' + u.id + '">Aktifkan</button>';
      }
    }
    html += '<button type="button" class="btn btn--ghost btn--sm btn--icon" data-action="edit" data-id="' + u.id + '" title="Edit"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>';
    return '<div class="table-actions">' + html + '</div>';
  }

  function renderTable() {
    var tbody = qs('#usersTableBody');
    if (!tbody) return;
    var filtered = filteredUsers();
    var total = filtered.length;
    var pages = Math.ceil(total / state.perPage) || 1;
    if (state.page > pages) state.page = pages;
    var start = (state.page - 1) * state.perPage;
    var pageItems = filtered.slice(start, start + state.perPage);

    tbody.innerHTML = pageItems.length
      ? pageItems
          .map(function (u, i) {
            return (
              '<tr><td>' + (start + i + 1) + '</td>' +
              '<td><div class="cell-user__name">' + escapeHtml(u.nama || '—') + '</div></td>' +
              '<td>' + escapeHtml(u.email || '—') + '</td>' +
              '<td>' + roleBadge(u.role) + '</td>' +
              '<td>' + statusBadge(u.status) + '</td>' +
              '<td>' + escapeHtml(formatDate(u.created_at)) + '</td>' +
              '<td class="no-print">' + actionButtons(u) + '</td></tr>'
            );
          })
          .join('')
      : '<tr><td colspan="7">Tidak ada pengguna ditemukan.</td></tr>';

    var info = qs('#usersPaginationInfo');
    if (info) {
      info.textContent =
        total === 0
          ? 'Tidak ada pengguna'
          : 'Menampilkan ' + (start + 1) + '–' + Math.min(start + state.perPage, total) + ' dari ' + total + ' pengguna';
    }

    var pag = qs('#usersPagination');
    if (pag) {
      var html = '';
      for (var i = 1; i <= Math.min(pages, 5); i++) {
        html += '<button type="button" class="pagination__page' + (i === state.page ? ' is-active' : '') + '" data-page="' + i + '">' + i + '</button>';
      }
      if (pages > 5) html += '<span style="padding:0 0.25rem">…</span><button type="button" class="pagination__page" data-page="' + pages + '">' + pages + '</button>';
      pag.innerHTML = html;
    }
  }

  function render() {
    renderKpi();
    renderTable();
  }

  function setFieldError(name, msg) {
    var err = document.querySelector('[data-error="' + name + '"]');
    if (err) err.textContent = msg || '';
  }

  function openModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.add('is-open');
    el.setAttribute('aria-hidden', 'false');
  }

  function closeModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('is-open');
    el.setAttribute('aria-hidden', 'true');
  }

  function openUserModal(user) {
    editingId = user ? String(user.id) : null;
    var modal = document.getElementById('formModalUser');
    var title = document.getElementById('formModalUserTitle');
    var text = modal ? modal.querySelector('.modal__text') : null;
    var pwGroup = document.getElementById('userPasswordGroup');
    var submit = document.getElementById('userSubmit');
    document.getElementById('formUser')?.reset();
    ['user_nama', 'user_email', 'user_password', 'user_role'].forEach(function (n) {
      setFieldError(n, '');
    });
    if (title) title.textContent = user ? 'Edit User' : 'Tambah User';
    if (text) text.textContent = user ? 'Ubah nama, email, atau role pengguna.' : 'Buat akun baru. Akun langsung aktif dan bisa login setelah dibuat.';
    if (pwGroup) pwGroup.style.display = user ? 'none' : '';
    if (user) {
      document.getElementById('userId').value = user.id;
      document.getElementById('user_nama').value = user.nama || '';
      document.getElementById('user_email').value = user.email || '';
      document.getElementById('user_role').value = user.role || '';
    } else {
      document.getElementById('userId').value = '';
    }
    if (submit) submit.textContent = user ? 'Simpan Perubahan' : 'Simpan';
    openModal('formModalUser');
  }

  function closeUserModal() {
    closeModal('formModalUser');
  }

  async function reload() {
    var data = await callApi({ action: 'list' });
    users = Array.isArray(data && data.users) ? data.users : [];
    render();
  }

  async function handleAction(action, id) {
    var user = users.find(function (u) {
      return String(u.id) === String(id);
    });
    if (action === 'edit') {
      openUserModal(user);
      return;
    }
    var confirmText = '';
    var okLabel = 'Ya, Lanjutkan';
    if (action === 'approve') {
      confirmText = 'Setujui pendaftaran "' + (user && user.nama ? user.nama : '') + '"? Akun akan langsung aktif.';
      okLabel = 'Ya, Setujui';
    } else if (action === 'deactivate') {
      confirmText = 'Nonaktifkan akun "' + (user && user.nama ? user.nama : '') + '"? Pengguna tidak akan bisa login.';
      okLabel = 'Ya, Nonaktifkan';
    } else if (action === 'activate') {
      confirmText = 'Aktifkan kembali akun "' + (user && user.nama ? user.nama : '') + '"?';
      okLabel = 'Ya, Aktifkan';
    }
    var ok = await openConfirm('Konfirmasi', confirmText, okLabel);
    if (!ok) return;
    try {
      if (action === 'approve') await callApi({ action: 'approve', id: String(id) });
      else if (action === 'deactivate') await callApi({ action: 'deactivate', id: String(id) });
      else if (action === 'activate') await callApi({ action: 'activate', id: String(id) });
      await reload();
      showToast('Status pengguna diperbarui.', 'success');
    } catch (err) {
      showToast(err && err.message ? err.message : 'Gagal memperbarui pengguna.', 'error');
    }
  }

  function init() {
    reload().catch(function (err) {
      showToast(err && err.message ? err.message : 'Gagal memuat data pengguna.', 'error');
    });

    qs('#userSearch')?.addEventListener('input', function (e) {
      state.search = e.target.value;
      state.page = 1;
      renderTable();
    });
    qs('#userRoleFilter')?.addEventListener('change', function (e) {
      state.role = e.target.value;
      state.page = 1;
      renderTable();
    });
    qs('#userStatusFilter')?.addEventListener('change', function (e) {
      state.status = e.target.value;
      state.page = 1;
      renderTable();
    });

    qs('#usersTableBody')?.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-action]');
      if (!btn) return;
      handleAction(btn.getAttribute('data-action'), btn.getAttribute('data-id'));
    });

    qs('#usersPagination')?.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-page]');
      if (!btn) return;
      state.page = Number(btn.getAttribute('data-page'));
      renderTable();
    });

    qs('#btnTambahUser')?.addEventListener('click', function () {
      openUserModal(null);
    });
    qs('#formModalUserCancel')?.addEventListener('click', closeUserModal);
    qs('#formModalUser')?.addEventListener('click', function (e) {
      if (e.target.id === 'formModalUser') closeUserModal();
    });

    qs('#formUser')?.addEventListener('submit', async function (e) {
      e.preventDefault();
      var nama = document.getElementById('user_nama').value.trim();
      var email = document.getElementById('user_email').value.trim();
      var role = document.getElementById('user_role').value;
      var password = document.getElementById('user_password').value;
      var valid = true;

      setFieldError('user_nama', '');
      setFieldError('user_email', '');
      setFieldError('user_password', '');
      setFieldError('user_role', '');

      if (nama.length < 3) {
        setFieldError('user_nama', 'Nama minimal 3 karakter.');
        valid = false;
      }
      if (!isEmail(email)) {
        setFieldError('user_email', 'Format email tidak valid.');
        valid = false;
      }
      if (!editingId && password.length < 8) {
        setFieldError('user_password', 'Password minimal 8 karakter.');
        valid = false;
      }
      if (!role) {
        setFieldError('user_role', 'Role wajib dipilih.');
        valid = false;
      }
      if (!valid) return;

      var submitBtn = qs('#userSubmit');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.classList.add('is-loading');
      }
      try {
        if (editingId) {
          await callApi({ action: 'update', id: editingId, nama: nama, email: email, role: role });
        } else {
          await callApi({ action: 'create', nama: nama, email: email, password: password, role: role });
        }
        closeUserModal();
        await reload();
        showToast(editingId ? 'Pengguna diperbarui.' : 'Pengguna baru ditambahkan.', 'success');
      } catch (err) {
        showToast(err && err.message ? err.message : 'Gagal menyimpan pengguna.', 'error');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.classList.remove('is-loading');
        }
      }
    });
  }

  document.addEventListener('DOMContentLoaded', async function () {
    try {
      if (window.kspAuthReady) await window.kspAuthReady;
    } catch (e) {
      return;
    }
    if (!window.kspProfile || window.kspProfile.role !== 'staff') {
      window.location.replace('login.html');
      return;
    }
    if (!document.getElementById('usersTableBody')) return;
    init();
  });
})();
