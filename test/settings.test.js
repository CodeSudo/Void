import test from 'node:test';
import assert from 'node:assert/strict';
import { settingMatches, topicIDs, groups } from '../src/account/settingsFilter.ts';

test('settings filter matches all words and respects categories', () => {
  const matches = (query, group = 'All') => topicIDs.filter(settingMatches(group, query));
  assert.deepEqual(matches('  CROSSFADE   gapless  '), ['sound']);
  assert.deepEqual(matches('private history'), ['listening']);
  assert.deepEqual(matches('offline', 'Music'), ['offline']);
  assert.deepEqual(matches('private', 'Controls'), []);
  assert.deepEqual(matches('  '), topicIDs);
  assert.ok(groups.every((name) => matches('', name).length > 0));
});
