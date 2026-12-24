import assert from 'node:assert/strict';
import test from 'node:test';

let apiRequest = async () => ({ status: 200, body: '{"url":"https://example.com/audio"}' });
globalThis.localStorage = { getItem: () => null };
globalThis.document = { documentElement: { dataset: {} } };
globalThis.window = {
  androidBridge: {},
  location: { protocol: 'https:', hostname: 'localhost', port: '', origin: 'https://localhost' },
  fetch: globalThis.fetch,
  setTimeout,
  clearTimeout,
  console,
  Capacitor: {
    PluginHeaders: [{
      name: 'MelodicAudio',
      methods: [
        { name: 'getLocalProxyOrigin', rtype: 'promise' },
        { name: 'apiRequest', rtype: 'promise' },
      ],
    }],
    nativePromise(_plugin, method, options) {
      if (method === 'getLocalProxyOrigin') return Promise.resolve({ origin: 'http://127.0.0.1:1234' });
      if (method === 'apiRequest') return apiRequest(options);
      throw new Error(`Unexpected native method: ${method}`);
    },
  },
};
globalThis.androidBridge = window.androidBridge;
globalThis.Capacitor = window.Capacitor;

const { initAndroidBridge } = await import('../src/lib/androidBridge.ts');
initAndroidBridge();
globalThis.fetch = (...args) => window.fetch(...args);
const { safeApiFetchJson } = await import('../src/lib/directResolver.ts');

test('aborts a slow native API call as soon as the signal fires', async () => {
  apiRequest = () => new Promise(() => {});
  const controller = new AbortController();
  const result = window.fetch('/api/yt-audio?videoId=4NRXx6U8ABQ', { signal: controller.signal });
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  await assert.rejects(
    Promise.race([
      result,
      new Promise((_, reject) => setTimeout(() => reject(new Error('abort did not finish promptly')), 200)),
    ]),
    { name: 'AbortError' }
  );
});

test('returns a completed native API response', async () => {
  apiRequest = async () => ({ status: 200, body: '{"url":"https://example.com/audio"}' });
  const response = await window.fetch('/api/yt-audio?videoId=4NRXx6U8ABQ', {
    signal: new AbortController().signal,
  });
  assert.deepEqual(await response.json(), { url: 'https://example.com/audio' });
});

test('does not start a native request when already aborted', async () => {
  let called = false;
  apiRequest = async () => { called = true; };
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(window.fetch('/api/search?q=test', { signal: controller.signal }), { name: 'AbortError' });
  assert.equal(called, false);
});

test('playback resolver timeout releases a stalled native request', async () => {
  apiRequest = () => new Promise(() => {});
  const result = await Promise.race([
    safeApiFetchJson('/api/yt-audio?videoId=4NRXx6U8ABQ', { timeoutMs: 20 }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('resolver remained blocked')), 200)),
  ]);
  assert.equal(result, null);
});
