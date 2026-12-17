import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readNbt, writeNbt, writeNbtRaw, T, type NbtRoot } from '../dist/nbt.js';

const compound = (entries: [string, import('../dist/nbt.js').Tag][]): NbtRoot => ({
  name: 'root',
  value: new Map(entries),
});

describe('readNbt / writeNbtRaw (круговая поездка, без gzip)', () => {
  it('простой compound: строка, int, long, byte, double, float', async () => {
    const root: NbtRoot = compound([
      ['name', { type: T.String, value: 'Тяжёлый литой медный cualquier' }],
      ['count', { type: T.Int, value: 42 }],
      ['big', { type: T.Long, value: 123456789012345n }],
      ['flag', { type: T.Byte, value: 1 }],
      ['weight', { type: T.Double, value: 3.14159265358979 }],
      ['temp', { type: T.Float, value: 2.5 }],
    ]);
    const bytes = writeNbtRaw(root);
    const parsed = await readNbt(bytes);
    assert.strictEqual(parsed.root.name, 'root');
    assert.strictEqual(parsed.gzipped, false);
    assert.strictEqual((parsed.root.value.get('name') as any).value, 'Тяжёлый литой медный cualquier');
    assert.strictEqual((parsed.root.value.get('count') as any).value, 42);
    assert.strictEqual((parsed.root.value.get('big') as any).value, 123456789012345n);
    assert.strictEqual((parsed.root.value.get('flag') as any).value, 1);
    assert.strictEqual((parsed.root.value.get('weight') as any).value, 3.14159265358979);
    assert.strictEqual((parsed.root.value.get('temp') as any).value, 2.5);
  });

  it('вложенный compound и список', async () => {
    const root: NbtRoot = compound([
      [
        'nested',
        { type: T.Compound, value: new Map([['inner', { type: T.Int, value: 7 }]]) },
      ],
      [
        'list',
        {
          type: T.List,
          elemType: T.Int,
          value: [
            { type: T.Int, value: 1 },
            { type: T.Int, value: 2 },
          ],
        },
      ],
    ]);
    const parsed = await readNbt(writeNbtRaw(root));
    const nested = parsed.root.value.get('nested') as any;
    assert.strictEqual(nested.type, T.Compound);
    assert.strictEqual((nested.value.get('inner') as any).value, 7);
    const list = parsed.root.value.get('list') as any;
    assert.strictEqual(list.elemType, T.Int);
    assert.strictEqual(list.value.length, 2);
    assert.strictEqual((list.value[0] as any).value, 1);
    assert.strictEqual((list.value[1] as any).value, 2);
  });

  it('массивы байт/интов/лонгов', async () => {
    const root: NbtRoot = compound([
      ['ba', { type: T.ByteArray, value: new Int8Array([1, -2, 3]) }],
      ['ia', { type: T.IntArray, value: new Int32Array([100, -200]) }],
      ['la', { type: T.LongArray, value: new BigInt64Array([1000000000000n, -2000000000000n]) }],
    ]);
    const parsed = await readNbt(writeNbtRaw(root));
    assert.deepStrictEqual([...(parsed.root.value.get('ba') as any).value], [1, -2, 3]);
    assert.deepStrictEqual([...(parsed.root.value.get('ia') as any).value], [100, -200]);
    assert.deepStrictEqual([...(parsed.root.value.get('la') as any).value], [1000000000000n, -2000000000000n]);
  });
});

describe('writeNbt (с gzip) + readNbt', () => {
  it('gzip-развёртка читает то же, что записала', async () => {
    const root: NbtRoot = compound([['data', { type: T.String, value: 'сжатый нобт с кириллицей' }]]);
    const gz = await writeNbt(root, true);
    const parsed = await readNbt(gz);
    assert.strictEqual(parsed.gzipped, true);
    assert.strictEqual((parsed.root.value.get('data') as any).value, 'сжатый нобт с кириллицей');
  });
  it('не-gzip вход не ломается', async () => {
    const root: NbtRoot = compound([['plain', { type: T.Byte, value: 5 }]]);
    const raw = writeNbtRaw(root);
    const parsed = await readNbt(raw);
    assert.strictEqual(parsed.gzipped, false);
    assert.strictEqual((parsed.root.value.get('plain') as any).value, 5);
  });
  it('корень не compound — ошибка', async () => {
    const bytes = new Uint8Array([T.String, 0, 0]);
    await assert.rejects(() => readNbt(bytes), /корень не compound/);
  });
});
