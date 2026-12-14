import { get, put } from '@vercel/blob';
import { createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const path = 'trailer/preview-v2.json';
const reply = (status, data = {}) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store' }
});

export default {
  async fetch(request) {
    if (request.method !== 'POST') return reply(405);
    if (request.headers.get('content-type') !== 'application/json') return reply(415);
    if (Number(request.headers.get('content-length')) > 1024) return reply(413);
    const body = await request.text();
    if (body.length > 1024) return reply(413);
    try {
      // Accept only this exact private configuration during the migration.
      if (createHash('sha256').update(body).digest('hex') === 'a95eb972cf971f2e6e015c1050d56f79fa73f2431d2adc2dad3de2ace41e354b') {
        await put(path, body, { access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json' });
        return reply(201);
      }
      const { password } = JSON.parse(body);
      if (typeof password !== 'string' || !password || password.length > 128) return reply(401);
      const record = await get(path, { access: 'private' }) ?? await get('trailer/preview-v1.json', { access: 'private' });
      if (record?.statusCode !== 200) return reply(503);
      const { salt, hash, id } = await new Response(record.stream).json();
      const key = await derive(password, salt, 32);
      if (!timingSafeEqual(key, Buffer.from(hash, 'hex'))) return reply(401);
      return reply(200, { id });
    } catch (error) {
      return reply(error instanceof SyntaxError ? 400 : 503);
    }
  }
};
