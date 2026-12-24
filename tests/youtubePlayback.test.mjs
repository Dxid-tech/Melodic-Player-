import assert from 'node:assert/strict';
import test from 'node:test';

class FakeAudio extends EventTarget {
  src = '';
  volume = 1;
  pause() {}
  load() {}
  play() { return Promise.resolve(); }
  getAttribute() { return this.src || null; }
  removeAttribute() { this.src = ''; }
}

const elements = new Map();
const calls = [];
const classes = new Set();
globalThis.Audio = FakeAudio;
globalThis.localStorage = { getItem: () => null };
globalThis.document = {
  hidden: false,
  documentElement: {
    classList: {
      toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); },
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
    },
  },
  addEventListener() {},
  removeEventListener() {},
  getElementById: (id) => elements.get(id) || null,
  querySelector: () => null,
  createElement: () => ({ id: '', style: {} }),
  body: { appendChild: (element) => elements.set(element.id, element) },
  head: { appendChild() {} },
};
globalThis.window = {
  location: { protocol: 'https:', hostname: 'example.test', port: '', origin: 'https://example.test' },
  innerHeight: 844,
  addEventListener() {},
  removeEventListener() {},
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  YT: {
    Player: class {
      constructor(_host, options) {
        calls.push({ initial: options.videoId, controls: options.playerVars.controls });
        setTimeout(() => options.events.onReady(), 0);
      }
      unMute() {}
      setVolume() {}
      pauseVideo() { calls.push('pause'); }
      playVideo() { calls.push('play'); }
      loadVideoById(id) { calls.push(id); }
      getPlayerState() { return 1; }
    },
  },
};
globalThis.fetch = () => { throw new Error('Unexpected alternate audio lookup'); };

const { audioEngine } = await import('../src/lib/audioEngine.ts');
await new Promise((resolve) => setTimeout(resolve, 5));

test('plays the selected video through the visible YouTube player', async () => {
  await audioEngine.loadAndPlay('4NRXx6U8ABQ');
  assert.ok(calls.includes('4NRXx6U8ABQ'));
  assert.equal(calls[0].controls, 0);
  assert.equal(audioEngine.ytMode, true);
  assert.equal(elements.get('melodic-yt-host').style.display, 'block');
  assert.ok(classes.has('melodic-yt-active'));
  let ytHomeTop = 410;
  const ytHomeTarget = {
    isConnected: true,
    getBoundingClientRect: () => ({
      top: ytHomeTop,
      bottom: ytHomeTop + 202,
      left: 18,
      width: 324,
      height: 202,
    }),
  };
  audioEngine.setYtHomeTarget(ytHomeTarget);
  assert.equal(elements.get('melodic-yt-host').style.top, '410px');
  assert.equal(elements.get('melodic-yt-host').style.left, '18px');
  assert.equal(elements.get('melodic-yt-host').style.width, '324px');
  assert.equal(elements.get('melodic-yt-host').style.height, '202px');
  assert.ok(classes.has('melodic-yt-home'));
  ytHomeTop = -40;
  audioEngine.updateYtHostLayout();
  assert.ok(!classes.has('melodic-yt-home'));
  assert.equal(elements.get('melodic-yt-host').style.position, '');
  ytHomeTop = 410;
  audioEngine.updateYtHostLayout();
  assert.ok(classes.has('melodic-yt-home'));
  audioEngine.setYtHomeTarget(null);
  assert.equal(elements.get('melodic-yt-host').style.position, '');
  assert.ok(!classes.has('melodic-yt-home'));
  audioEngine.setOverlayHidden(true);
  assert.ok(classes.has('melodic-yt-sheet-open'));
  assert.equal(elements.get('melodic-yt-host').style.display, 'block');
  audioEngine.setOverlayHidden(false);
  audioEngine.pause();
  assert.equal(calls.at(-1), 'pause');
  audioEngine.play();
  assert.equal(calls.at(-1), 'play');
  audioEngine.pause();
});

test('does not silently replace a preview or an unresolved track', async () => {
  const errors = [];
  audioEngine.onError = (message) => errors.push(message);
  await audioEngine.loadAndPlay('https://example.test/preview.m4a', { codec: 'AAC · Preview' });
  assert.equal(audioEngine.ytMode, false);
  assert.equal(elements.get('melodic-yt-host').style.display, 'none');
  assert.ok(!classes.has('melodic-yt-active'));
  await audioEngine.loadAndPlay('resolve://artist%20title');
  assert.equal(errors.length, 2);
  assert.match(errors[0], /muestra/i);
  assert.match(errors[1], /YouTube/i);
});

test('switches the expanded player and sheet layout', () => {
  audioEngine.setYtFullscreenVisible(true);
  assert.ok(classes.has('melodic-yt-expanded'));
  audioEngine.setOverlayHidden(true);
  assert.ok(classes.has('melodic-yt-sheet-open'));
  audioEngine.setOverlayHidden(false);
  audioEngine.setYtFullscreenVisible(false);
  assert.ok(!classes.has('melodic-yt-expanded'));
  assert.ok(!classes.has('melodic-yt-sheet-open'));
});

test('continues to play a local audio file without the YouTube player', async () => {
  await audioEngine.loadAndPlay('blob:local-track', { codec: 'FLAC' });
  assert.equal(audioEngine.audio.src, 'blob:local-track');
  assert.equal(audioEngine.ytMode, false);
  assert.equal(elements.get('melodic-yt-host').style.display, 'none');
});
