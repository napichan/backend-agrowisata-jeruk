import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:5000';

function getAdminCreds() {
  const raw = fs.readFileSync('d:/Framework/backend-agrowisata-jeruk/.env', 'utf8');
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD };
}

test('DELETE /api/admin/users/:id tanpa token harus ditolak (401)', async () => {
  const res = await fetch(`${BACKEND_URL}/api/admin/users/999999`, {
    method: 'DELETE',
  });
  assert.equal(res.status, 401);
});

test('Admin tidak bisa menghapus akunnya sendiri (409) dan user tidak ada mengembalikan 404', async () => {
  const creds = getAdminCreds();
  const loginRes = await fetch(`${BACKEND_URL}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(creds),
  });
  assert.equal(loginRes.status, 200);
  const { access_token: token, user } = await loginRes.json();

  // Coba hapus diri sendiri -> 409
  const selfRes = await fetch(`${BACKEND_URL}/api/admin/users/${user.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(selfRes.status, 409);

  // Coba hapus ID tidak ada -> 404
  const notFoundRes = await fetch(`${BACKEND_URL}/api/admin/users/9999999`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(notFoundRes.status, 404);

  // Logout sesi uji
  await fetch(`${BACKEND_URL}/api/admin/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
});
