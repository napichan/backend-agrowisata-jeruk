import test from 'node:test';
import assert from 'node:assert/strict';

const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:5000';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://127.0.0.1:3000';

test('Akses langsung /uploads/payments/* harus ditolak (404)', async () => {
  const res = await fetch(`${BACKEND_URL}/uploads/payments/test.jpg`);
  assert.equal(res.status, 404);
});

test('Endpoint slip pembayaran admin tanpa token harus ditolak (401)', async () => {
  const res = await fetch(`${BACKEND_URL}/api/admin/payments/1/proof`);
  assert.equal(res.status, 401);
});

test('Path traversal pada endpoint slip pembayaran harus ditolak (401)', async () => {
  const res = await fetch(`${BACKEND_URL}/api/admin/payments/..%2F..%2F.env/proof`);
  assert.equal(res.status, 401);
});

test('Proxy frontend ke endpoint slip pembayaran tanpa cookie agro_token harus ditolak (401)', async () => {
  const res = await fetch(`${FRONTEND_URL}/api/backend/api/admin/payments/1/proof`);
  assert.equal(res.status, 401);
});

test('Upload slip pembayaran user tanpa token harus ditolak (401)', async () => {
  const res = await fetch(`${BACKEND_URL}/api/user/bookings/999999/payment-proof`, {
    method: 'POST',
  });
  assert.equal(res.status, 401);
});
