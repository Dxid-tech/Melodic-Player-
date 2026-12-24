import assert from 'node:assert/strict';
import test from 'node:test';
import { isUnavailableTrack, isUnavailableYouTubeError, removeUnavailableFromQueue } from '../src/lib/unavailableTracks.ts';

const videoId = '4NRXx6U8ABQ';
const track = (id, youtubeId = videoId, extra = {}) => ({ id, youtubeId, src: youtubeId, platform: 'youtube', ...extra });

test('only definitive YouTube availability errors cause hiding', () => {
  for (const code of [100, 101, 150]) assert.equal(isUnavailableYouTubeError(code), true);
  for (const code of [0, 2, 5, 153]) assert.equal(isUnavailableYouTubeError(code), false);
});

test('does not hide an available local copy of an unavailable video', () => {
  const ids = new Set([videoId]);
  assert.equal(isUnavailableTrack(track('remote'), ids), true);
  assert.equal(isUnavailableTrack(track('offline', videoId, { storageUri: 'offline://offline' }), ids), false);
  assert.equal(isUnavailableTrack(track('local', videoId, { platform: 'local' }), ids), false);
});

test('removes all unavailable queue entries and selects the next valid track', () => {
  const good = track('good', 'abcdefghijk');
  const tracks = [track('before'), good, track('current'), track('duplicate'), track('last', '12345678901')];
  const result = removeUnavailableFromQueue(tracks, videoId, 2);
  assert.deepEqual(result.remaining.map((item) => item.id), ['good', 'last']);
  assert.equal(result.nextIndex, 1);
  assert.equal(removeUnavailableFromQueue([track('only')], videoId, 0).nextIndex, -1);
});
