/**
 * Edge Function: admin-user-management
 * Semua operasi administratif pengguna (list/create/update/approve/activate/deactivate)
 * hanya untuk role 'staff' dengan status 'active'.
 *
 * Deploy:
 *   supabase functions deploy admin-user-management
 */
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_ROLES = ['staff', 'ketua', 'anggota'];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function isEmail(v: unknown): v is string {
  return typeof v === 'string' && EMAIL_RE.test(v.trim());
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Method tidak didukung.' }, 405);

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return json({ error: 'Konfigurasi server belum lengkap.' }, 500);
    }

    // 1. Validasi Bearer token & identitas pemanggil
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) return json({ error: 'Token otorisasi tidak ditemukan.' }, 401);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData.user) {
      return json({ error: 'Sesi tidak valid atau sudah kedaluwarsa.' }, 401);
    }
    const callerId = userData.user.id;

    // 2. Role & status pemanggil diambil langsung dari profiles (bukan metadata/frontend)
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: caller, error: callerErr } = await admin
      .from('profiles')
      .select('id, role, status')
      .eq('id', callerId)
      .maybeSingle();
    if (callerErr) throw callerErr;
    if (!caller || caller.role !== 'staff' || caller.status !== 'active') {
      return json({ error: 'Hanya staff aktif yang dapat mengelola pengguna.' }, 403);
    }

    // 3. Payload
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || typeof body.action !== 'string') {
      return json({ error: 'Payload tidak valid.' }, 400);
    }
    const action = body.action;

    function parseId(v: unknown): string | null {
      return typeof v === 'string' && UUID_RE.test(v) ? v : null;
    }

    async function getTarget(id: string) {
      const { data, error } = await admin
        .from('profiles')
        .select('id, nama, email, role, status')
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      return data;
    }

    async function countOtherActiveStaff(excludeId: string) {
      const { count, error } = await admin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'staff')
        .eq('status', 'active')
        .neq('id', excludeId);
      if (error) throw error;
      return count || 0;
    }

    switch (action) {
      case 'list': {
        const { data, error } = await admin
          .from('profiles')
          .select('id, nama, email, role, status, created_at, approved_at, approved_by')
          .order('created_at', { ascending: false });
        if (error) throw error;
        const rows = data || [];
        const approverIds = Array.from(
          new Set(rows.map((p: { approved_by?: string }) => p.approved_by).filter(Boolean))
        ) as string[];
        let approverNames: Record<string, string> = {};
        if (approverIds.length) {
          const { data: approvers } = await admin
            .from('profiles')
            .select('id, nama')
            .in('id', approverIds);
          approverNames = Object.fromEntries(
            (approvers || []).map((a: { id: string; nama?: string }) => [a.id, a.nama || '—'])
          );
        }
        const users = rows.map((p: { approved_by?: string; [k: string]: unknown }) => ({
          ...p,
          approved_by_name: p.approved_by ? approverNames[p.approved_by] || null : null,
        }));
        return json({ users });
      }

      case 'create': {
        const nama = typeof body.nama === 'string' ? body.nama.trim() : '';
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const role = body.role;
        if (nama.length < 3) return json({ error: 'Nama minimal 3 karakter.' }, 400);
        if (!isEmail(email)) return json({ error: 'Format email tidak valid.' }, 400);
        if (password.length < 8) return json({ error: 'Password minimal 8 karakter.' }, 400);
        if (!VALID_ROLES.includes(role)) return json({ error: 'Role tidak valid.' }, 400);

        const { data: created, error: createErr } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { nama },
        });
        if (createErr || !created.user) {
          const msg = createErr ? createErr.message : 'Gagal membuat akun.';
          return json({ error: /already|exists|registered|duplicate/i.test(msg) ? 'Email sudah terdaftar.' : msg }, 400);
        }
        const newId = created.user.id;
        const now = new Date().toISOString();
        const { error: profErr } = await admin.from('profiles').upsert({
          id: newId,
          nama,
          email,
          role,
          status: 'active',
          approved_at: now,
          approved_by: callerId,
        });
        if (profErr) {
          return json({ error: 'Akun auth dibuat, tetapi gagal mengatur profil: ' + profErr.message }, 500);
        }
        return json({ ok: true, id: newId });
      }

      case 'update': {
        const id = parseId(body.id);
        if (!id) return json({ error: 'ID pengguna tidak valid.' }, 400);
        const target = await getTarget(id);
        if (!target) return json({ error: 'Pengguna tidak ditemukan.' }, 404);

        const nama = typeof body.nama === 'string' ? body.nama.trim() : undefined;
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : undefined;
        const role = typeof body.role === 'string' ? body.role : undefined;
        if (nama !== undefined && nama.length < 3) return json({ error: 'Nama minimal 3 karakter.' }, 400);
        if (email !== undefined && !isEmail(email)) return json({ error: 'Format email tidak valid.' }, 400);
        if (role !== undefined && !VALID_ROLES.includes(role)) return json({ error: 'Role tidak valid.' }, 400);

        // Staf tidak boleh mengubah role dirinya sendiri
        if (id === callerId && role !== undefined && role !== target.role) {
          return json({ error: 'Tidak dapat mengubah role akun sendiri.' }, 403);
        }
        // Lindungi Staff aktif terakhir dari penurunan role
        if (
          target.role === 'staff' &&
          target.status === 'active' &&
          role !== undefined &&
          role !== 'staff' &&
          (await countOtherActiveStaff(id)) === 0
        ) {
          return json({ error: 'Tidak dapat menurunkan role Staff aktif terakhir.' }, 400);
        }

        const patch: Record<string, string> = {};
        if (nama !== undefined) patch.nama = nama;
        if (email !== undefined) patch.email = email;
        if (role !== undefined) patch.role = role;
        if (Object.keys(patch).length === 0) return json({ ok: true });

        // Sinkronkan auth.users dulu (email & metadata), baru profiles
        const authPatch: Record<string, unknown> = {};
        if (email !== undefined) authPatch.email = email;
        if (nama !== undefined) authPatch.user_metadata = { nama };
        if (Object.keys(authPatch).length) {
          const { error: authErr } = await admin.auth.admin.updateUserById(id, authPatch);
          if (authErr) {
            return json({ error: authErr.message || 'Gagal memperbarui akun auth.' }, 400);
          }
        }
        const { error: profErr } = await admin.from('profiles').update(patch).eq('id', id);
        if (profErr) throw profErr;
        return json({ ok: true });
      }

      case 'approve': {
        const id = parseId(body.id);
        if (!id) return json({ error: 'ID pengguna tidak valid.' }, 400);
        const target = await getTarget(id);
        if (!target) return json({ error: 'Pengguna tidak ditemukan.' }, 404);
        if (id === callerId) {
          return json({ error: 'Tidak dapat menyetujui akun sendiri.' }, 403);
        }
        if (target.status !== 'pending') {
          return json({ error: 'Hanya akun berstatus pending yang dapat disetujui.' }, 400);
        }
        const { error } = await admin
          .from('profiles')
          .update({
            status: 'active',
            approved_at: new Date().toISOString(),
            approved_by: callerId,
          })
          .eq('id', id);
        if (error) throw error;
        return json({ ok: true });
      }

      case 'activate':
      case 'deactivate': {
        const id = parseId(body.id);
        if (!id) return json({ error: 'ID pengguna tidak valid.' }, 400);
        if (id === callerId) {
          return json({ error: 'Tidak dapat mengubah status akun sendiri.' }, 403);
        }
        const target = await getTarget(id);
        if (!target) return json({ error: 'Pengguna tidak ditemukan.' }, 404);
        const want = action === 'activate' ? 'active' : 'inactive';
        if (
          want === 'inactive' &&
          target.role === 'staff' &&
          target.status === 'active' &&
          (await countOtherActiveStaff(id)) === 0
        ) {
          return json({ error: 'Tidak dapat menonaktifkan Staff aktif terakhir.' }, 400);
        }
        const { error } = await admin.from('profiles').update({ status: want }).eq('id', id);
        if (error) throw error;
        return json({ ok: true });
      }

      case 'delete': {
        const id = parseId(body.id);
        if (!id) return json({ error: 'ID pengguna tidak valid.' }, 400);
        if (id === callerId) {
          return json({ error: 'Tidak dapat menghapus akun sendiri.' }, 403);
        }
        const target = await getTarget(id);
        if (!target) return json({ error: 'Pengguna tidak ditemukan.' }, 404);
        if (
          target.role === 'staff' &&
          target.status === 'active' &&
          (await countOtherActiveStaff(id)) === 0
        ) {
          return json({ error: 'Tidak dapat menghapus Staff aktif terakhir.' }, 400);
        }

        // Lepas tautan anggota & referensi approver sebelum menghapus user auth
        const { error: unlinkErr } = await admin.from('anggota').update({ user_id: null }).eq('user_id', id);
        if (unlinkErr) throw unlinkErr;
        const { error: approverErr } = await admin.from('profiles').update({ approved_by: null }).eq('approved_by', id);
        if (approverErr) throw approverErr;

        const { error: delAuthErr } = await admin.auth.admin.deleteUser(id);
        if (delAuthErr) {
          const msg = delAuthErr.message || 'Gagal menghapus akun pengguna.';
          if (/foreign key|constraint|referenced|violates/i.test(msg)) {
            return json(
              { error: 'Akun ini masih terhubung dengan riwayat transaksi sehingga tidak dapat dihapus. Gunakan Nonaktifkan.' },
              409
            );
          }
          return json({ error: msg }, 400);
        }

        // Pastikan baris profiles ikut terhapus bila tidak cascade
        await admin.from('profiles').delete().eq('id', id);
        return json({ ok: true });
      }

      default:
        return json({ error: 'Aksi tidak dikenal.' }, 400);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan server.';
    return json({ error: message }, 500);
  }
});
