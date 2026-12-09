import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getSignedCloudinaryUrl,
  isCloudinaryConfigured,
  isCloudinaryProofPath,
  parseCloudinaryProofPath,
} from '../src/services/cloudinary.service.ts';

test('isCloudinaryConfigured mendeteksi env Cloudinary dengan benar', () => {
  const prevName = process.env.CLOUDINARY_CLOUD_NAME;
  const prevKey = process.env.CLOUDINARY_API_KEY;
  const prevSecret = process.env.CLOUDINARY_API_SECRET;
  const prevUrl = process.env.CLOUDINARY_URL;

  try {
    delete process.env.CLOUDINARY_URL;
    process.env.CLOUDINARY_CLOUD_NAME = '';
    process.env.CLOUDINARY_API_KEY = '';
    process.env.CLOUDINARY_API_SECRET = '';
    assert.equal(isCloudinaryConfigured(), false);

    process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
    process.env.CLOUDINARY_API_KEY = '123456';
    process.env.CLOUDINARY_API_SECRET = 'super-secret';
    assert.equal(isCloudinaryConfigured(), true);
  } finally {
    process.env.CLOUDINARY_CLOUD_NAME = prevName;
    process.env.CLOUDINARY_API_KEY = prevKey;
    process.env.CLOUDINARY_API_SECRET = prevSecret;
    process.env.CLOUDINARY_URL = prevUrl;
  }
});

test('parseCloudinaryProofPath memvalidasi format dan menolak path traversal', () => {
  assert.equal(isCloudinaryProofPath('cloudinary://image/agrowisata/p1'), true);
  assert.equal(isCloudinaryProofPath('uploads/payments/p1.jpg'), false);

  assert.deepEqual(
    parseCloudinaryProofPath('cloudinary://image/agrowisata-jeruk/payments/booking-1'),
    { resourceType: 'image', publicId: 'agrowisata-jeruk/payments/booking-1' },
  );

  assert.deepEqual(
    parseCloudinaryProofPath('cloudinary://raw/agrowisata-jeruk/payments/slip.pdf'),
    { resourceType: 'raw', publicId: 'agrowisata-jeruk/payments/slip.pdf' },
  );

  assert.equal(parseCloudinaryProofPath('cloudinary://image/../etc/passwd'), null);
  assert.equal(parseCloudinaryProofPath('cloudinary://video/agrowisata/clip'), null);
  assert.equal(parseCloudinaryProofPath('uploads/payments/proof.jpg'), null);
});

test('getSignedCloudinaryUrl menghasilkan URL bertanda tangan untuk asset authenticated', () => {
  const prevName = process.env.CLOUDINARY_CLOUD_NAME;
  const prevKey = process.env.CLOUDINARY_API_KEY;
  const prevSecret = process.env.CLOUDINARY_API_SECRET;

  try {
    process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
    process.env.CLOUDINARY_API_KEY = '123456';
    process.env.CLOUDINARY_API_SECRET = 'super-secret';

    const signed = getSignedCloudinaryUrl('cloudinary://image/agrowisata-jeruk/payments/booking-1');
    assert.ok(signed);
    assert.match(signed, /^https:\/\/res\.cloudinary\.com\/demo-cloud\/image\/authenticated\/s--/);
    assert.equal(getSignedCloudinaryUrl('cloudinary://image/../evil'), null);
  } finally {
    process.env.CLOUDINARY_CLOUD_NAME = prevName;
    process.env.CLOUDINARY_API_KEY = prevKey;
    process.env.CLOUDINARY_API_SECRET = prevSecret;
  }
});
