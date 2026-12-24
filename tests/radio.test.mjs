import assert from 'node:assert/strict';
import test from 'node:test';
import { diversifyRadioTracks, hasCompatibleRadioGenre } from '../src/lib/radio.ts';

const track = (id, artist) => ({ id, artist, title: id });

test('interleaves available artists without losing their relative order', () => {
  const seed = track('seed', 'Alpha');
  const input = [track('a1', 'Alpha'), track('a2', 'Alpha'), track('b1', 'Beta'), track('b2', 'Beta')];
  assert.deepEqual(diversifyRadioTracks(input, seed).map((t) => t.id), ['b1', 'a1', 'b2', 'a2']);
  assert.equal(input[0].id, 'a1');
});

test('keeps all tracks when artists are unavailable or identical', () => {
  const input = [track('a', 'Alpha'), track('b', ''), track('c', 'Alpha')];
  assert.deepEqual(diversifyRadioTracks(input, track('seed', 'Alpha')).map((t) => t.id), ['a', 'b', 'c']);
});

test('excludes conflicting known genres while allowing missing genre metadata', () => {
  const seed = { ...track('seed', 'Alpha'), genre: 'Electronic' };
  assert.equal(hasCompatibleRadioGenre(seed, { ...track('a', 'Beta'), genre: ' electronic ' }), true);
  assert.equal(hasCompatibleRadioGenre(seed, { ...track('b', 'Beta'), genre: 'Rock' }), false);
  assert.equal(hasCompatibleRadioGenre(seed, track('c', 'Beta')), true);
});
