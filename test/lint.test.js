import test from 'node:test';
import assert from 'node:assert/strict';
import { lintSource } from '../scripts/lint.mjs';

test('client lint reports locations for unsafe JSX, async callbacks, explicit any and debugging statements', () => {
  const results = lintSource(
    'fixture.tsx',
    [
      'const data: any = {};',
      'debugger;',
      'items.some(async (item) => item.id);',
      'const row = <div dangerouslySetInnerHTML={data} />;',
      'new Promise(async resolve=>resolve());',
      'console.log(data);',
      'eval(data);',
    ].join('\n'),
  );
  assert.equal(results.length, 7);
  results.forEach((line, i) => assert.ok(line.startsWith('fixture.tsx:' + (i + 1) + ':')));
  assert.deepEqual(
    lintSource('fixture.tsx', 'const row = <p>any text</p>; await Promise.all(items.map(async item=>item.id));'),
    [],
  );
});
