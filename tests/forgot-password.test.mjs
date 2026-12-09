import test from 'node:test';
import assert from 'node:assert/strict';

const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:5000';

test('request-otp menolak format email tidak valid (400)', async () => {
  const res = await fetch(`${BACKEND_URL}/api/user/forgot-password/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'bukan-email' }),
  });
  assert.equal(res.status, 400);
});

test('request-otp menolak email yang belum terdaftar (404) agar pengguna tidak menunggu OTP semu', async () => {
  const res = await fetch(`${BACKEND_URL}/api/user/forgot-password/request-otp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'tidak-terdaftar-999@example.com' }),
  });
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.match(body.message, /belum terdaftar/i);
});

test('reset menolak OTP bukan 6 digit dan sandi lemah (400)', async () => {
  const resBadOtp = await fetch(`${BACKEND_URL}/api/user/forgot-password/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'pengguna@example.com',
      otp: '12ab',
      new_password: 'Password123',
    }),
  });
  assert.equal(resBadOtp.status, 400);

  const resWeakPass = await fetch(`${BACKEND_URL}/api/user/forgot-password/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'pengguna@example.com',
      otp: '123456',
      new_password: 'pendek',
    }),
  });
  assert.equal(resWeakPass.status, 400);
});

test('reset menolak OTP yang tidak ditemukan di database (400)', async () => {
  const res = await fetch(`${BACKEND_URL}/api/user/forgot-password/reset`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'tidak-ada-otp-999@example.com',
      otp: '123456',
      new_password: 'Password123',
    }),
  });
  assert.equal(res.status, 400);
});
