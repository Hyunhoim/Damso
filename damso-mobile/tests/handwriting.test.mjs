import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storyHandwriting } from '../src/data/handwriting.ts';
import { parseRoomMessage } from '../src/data/stories.ts';

test('the handwriting picker lists the three supplied fonts with the fixed default first', () => {
  assert.deepEqual(storyHandwriting, ['StoryHandOne', 'StoryHandTwo', 'StoryHandThree']);
});
test('frame and book events map to fixed destinations, ignoring arbitrary URLs', () => {
  assert.equal(parseRoomMessage('{"type":"damso-open-album"}'), 'album');
  assert.equal(parseRoomMessage({ type: 'damso-open-library' }), 'library');
  assert.equal(parseRoomMessage({ type: 'open', url: 'https://example.com' }), null);
});
