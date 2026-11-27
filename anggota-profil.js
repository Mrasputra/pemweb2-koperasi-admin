/**
 * Halaman Profil Saya (portal anggota).
 * Anggota hanya boleh mengubah nama, alamat, dan no_hp pada barisnya sendiri
 * (user_id = auth.uid()); kolom lain tidak dikirim ke update.
 */
(function () {
  'use strict';

  var record = null;
  var accountEmail = '';
  var saved = { nama: '', alamat: '', no_hp: '' };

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

  function formatDateId(iso) {
    if (window.KSP && typeof window.KSP.formatDateId === 'function') {
      return window.KSP.formatDateId(iso);
    }
    if (!iso) return '—';
    var d = new Date(iso);
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function statusBadge(status) {
    var cls = status === 'Aktif' ? 'success' : status === 'Nonaktif' ? 'muted' : 'warning';
    return '<span class="badge badge--' + cls + '">' + escapeHtml(status || '—') + '</span>';
  }

  function setFieldError(name, msg) {
    var err = document.querySelector('[data-error="' + name + '"]');
    if (err) err.textContent = msg || '';
    var input = document.getElementById(name);
    if (input) input.classList.toggle('is-invalid', !!msg);
  }

  function fieldValues() {
    return {
      nama: (qs('#prof_nama')?.value || '').trim(),
      alamat: (qs('#prof_alamat')?.value || '').trim(),
      no_hp: (qs('#prof_no_hp')?.value || '').trim(),
    };
  }

  function validateFields() {
    var v = fieldValues();
    var valid = true;
    setFieldError('prof_nama', '');
    setFieldError('prof_alamat', '');
    setFieldError('prof_no_hp', '');
    if (v.nama.length < 3) {
      setFieldError('prof_nama', 'Nama minimal 3 karakter.');
      valid = false;
    }
    if (v.alamat.length < 10) {
      setFieldError('prof_alamat', 'Alamat minimal 10 karakter.');
      valid = false;
    }
    if (!/^(\+62|08)\d{8,12}$/.test(v.no_hp)) {
      setFieldError('prof_no_hp', 'No. HP harus 10–14 digit diawali 08 atau +62.');
      valid = false;
    }
    return valid;
  }

  function isDirty() {
    var v = fieldValues();
    return v.nama !== saved.nama || v.alamat !== saved.alamat || v.no_hp !== saved.no_hp;
  }

  function updateSaveState() {
    var btn = qs('#profSimpan');
    if (!btn) return;
    var hasError = ['prof_nama', 'prof_alamat', 'prof_no_hp'].some(function (n) {
      var el = document.querySelector('[data-error="' + n + '"]');
      return el && el.textContent.trim() !== '';
    });
    btn.disabled = hasError || !isDirty();
  }

  function refreshValidation() {
    validateFields();
    updateSaveState();
  }

  function profileField(label, valueHtml) {
    return (
      '<div class="profile-card__item"><div class="profile-card__label">' +
      escapeHtml(label) +
      '</div><div class="profile-card__value">' +
      valueHtml +
      '</div></div>'
    );
  }

  function renderAccountInfo() {
    var el = qs('#profilAkunInfo');
    if (!el || !record) return;
    el.innerHTML =
      profileField('No. Anggota', escapeHtml(record.no_anggota || '—')) +
      profileField('Email', escapeHtml(accountEmail || '—')) +
      profileField('Tanggal Bergabung', escapeHtml(formatDateId(record.tgl_gabung))) +
      profileField('Status', statusBadge(record.status));
  }

  function fillForm() {
    qs('#prof_nama').value = record.nama || '';
    qs('#prof_alamat').value = record.alamat || '';
    qs('#prof_no_hp').value = record.no_hp || '';
    saved = { nama: record.nama || '', alamat: record.alamat || '', no_hp: record.no_hp || '' };
    ['prof_nama', 'prof_alamat', 'prof_no_hp'].forEach(function (n) {
      setFieldError(n, '');
    });
    updateSaveState();
  }

  function render() {
    var loading = qs('#profilLoading');
    var empty = qs('#profilBelumTersambung');
    var content = qs('#profilContent');
    if (loading) loading.hidden = true;
    if (!record) {
      if (empty) empty.hidden = false;
      if (content) content.hidden = true;
      return;
    }
    if (empty) empty.hidden = true;
    if (content) content.hidden = false;
    renderAccountInfo();
    fillForm();
  }

  async function load() {
    try {
      var uid = window.kspUserId;
      if (!uid) return;
      var res = await db().from('anggota').select('*').eq('user_id', uid).maybeSingle();
      if (res.error) throw res.error;
      record = res.data || null;
      var userRes = await db().auth.getUser();
      if (userRes && userRes.data && userRes.data.user) {
        accountEmail = userRes.data.user.email || '';
      }
    } catch (err) {
      console.error('Gagal memuat profil anggota:', err);
      showToast('Gagal memuat data profil.', 'error');
    }
    render();
  }

  function init() {
    load();

    ['prof_nama', 'prof_alamat', 'prof_no_hp'].forEach(function (id) {
      var el = document.getElementById(id);
      el?.addEventListener('input', refreshValidation);
      el?.addEventListener('blur', refreshValidation);
    });

    qs('#profBatal')?.addEventListener('click', function () {
      if (!record) return;
      qs('#prof_nama').value = saved.nama;
      qs('#prof_alamat').value = saved.alamat;
      qs('#prof_no_hp').value = saved.no_hp;
      refreshValidation();
    });

    qs('#formProfil')?.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!record || !window.kspUserId) return;
      refreshValidation();
      if (!validateFields() || !isDirty()) return;

      var v = fieldValues();
      var btn = qs('#profSimpan');
      if (btn) {
        btn.disabled = true;
        btn.classList.add('is-loading');
      }
      try {
        var res = await db()
          .from('anggota')
          .update({ nama: v.nama, alamat: v.alamat, no_hp: v.no_hp })
          .eq('user_id', window.kspUserId)
          .select();
        if (res.error) throw res.error;
        if (!res.data || res.data.length === 0) {
          throw new Error('Data anggota tidak ditemukan atau tidak dapat diperbarui.');
        }
        record.nama = v.nama;
        record.alamat = v.alamat;
        record.no_hp = v.no_hp;
        saved = { nama: v.nama, alamat: v.alamat, no_hp: v.no_hp };
        renderAccountInfo();
        updateSaveState();
        showToast('Profil berhasil diperbarui', 'success');
      } catch (err) {
        console.error('Gagal menyimpan profil:', err);
        var msg = (err && err.message) || 'Gagal menyimpan profil.';
        if (/Anggota hanya boleh/i.test(msg)) {
          showToast(msg, 'error');
        } else {
          showToast(msg || 'Gagal menyimpan profil.', 'error');
        }
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.classList.remove('is-loading');
          updateSaveState();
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
    if (!window.kspProfile || window.kspProfile.role !== 'anggota' || !window.kspUserId) {
      window.location.replace('login.html');
      return;
    }
    init();
  });
})();
