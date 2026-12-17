import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readNbt, writeNbt, T, type NbtRoot, type Tag } from '../dist/nbt.js';
import {
  applyEdits,
  schematicFromLibrary,
  savedEdits,
  DEFAULT_SHAPE,
  countBlocks,
  COPYCAT_BASE,
  REMOVE,
} from '../dist/schematicFile.js';

const str = (v: string): Tag => ({ type: T.String, value: v });
const int = (v: number): Tag => ({ type: T.Int, value: v });
const compound = (entries: [string, Tag][]): Tag => ({ type: T.Compound, value: new Map(entries) });
const intList = (v: number[]): Tag => ({ type: T.List, elemType: T.Int, value: v.map((x) => int(x)) });

const blockTag = (pos: number[], state: number, nbt: Tag | null = null): Tag => {
  const entries: [string, Tag][] = [
    ['pos', intList(pos)],
    ['state', int(state)],
  ];
  if (nbt) entries.push(['nbt', nbt]);
  return compound(entries);
};

const makeRoot = (paletteNames: string[], blocks: Tag[]): NbtRoot => ({
  name: 'schematic',
  value: new Map([
    ['DataVersion', int(3837)],
    ['size', intList([3, 1, 3])],
    ['palette', { type: T.List, elemType: T.Compound, value: paletteNames.map((n) => compound([['Name', str(n)]])) }],
    ['blocks', { type: T.List, elemType: T.Compound, value: blocks }],
  ]),
});

const parse = async (root: NbtRoot) => {
  const raw = await writeNbt(root, false);
  return readNbt(raw);
};

describe('applyEdits: обычные замены и удаление', () => {
  it('заменяет блоки по палитре и удаляет по REMOVE', async () => {
    const root = makeRoot(['minecraft:stone', 'minecraft:dirt'], [blockTag([0, 0, 0], 0), blockTag([1, 0, 0], 1)]);
    const parsed = await parse(root);
    const rules = new Map([
      ['minecraft:stone', 'minecraft:cobblestone'],
      ['minecraft:dirt', REMOVE],
    ]);
    const out = await applyEdits(parsed, rules, { ...DEFAULT_SHAPE, crop: false });
    const reparsed = await readNbt(out);
    const blocks = reparsed.root.value.get('blocks') as any;
    // stone→cobblestone остался, dirt удалён
    assert.strictEqual(blocks.value.length, 1);
    const state = blocks.value[0].value.get('state') as any;
    const palette = reparsed.root.value.get('palette') as any;
    const name = (palette.value[state.value] as any).value.get('Name') as any;
    assert.strictEqual(name.value, 'minecraft:cobblestone');
  });

  it('countBlocks считает блоки и палитру без позиций', async () => {
    const root = makeRoot(['minecraft:stone', 'minecraft:dirt', 'minecraft:cobblestone'], [blockTag([0, 0, 0], 0)]);
    const parsed = await parse(root);
    const counts = countBlocks(parsed);
    assert.strictEqual(counts.get('minecraft:stone'), 1);
    assert.strictEqual(counts.get('minecraft:dirt'), 0);
    assert.strictEqual(counts.get('minecraft:cobblestone'), 0);
  });
});

describe('applyEdits: пары копиката + материал', () => {
  it('меняет материал копиката по паре', async () => {
    const blockNbt = compound([
      ['id', str('copycats:copycat_block')],
      [
        'Item',
        compound([
          ['id', str('minecraft:bricks')],
          ['count', int(1)],
        ]),
      ],
      ['Material', compound([['Name', str('minecraft:bricks')]])],
    ]);
    const root = makeRoot(['copycats:copycat_block'], [blockTag([0, 0, 0], 0, blockNbt)]);
    const parsed = await parse(root);
    const rules = new Map([['copycats:copycat_block+minecraft:bricks', 'copycats:copycat_block+minecraft:planks']]);
    const out = await applyEdits(parsed, rules, { ...DEFAULT_SHAPE, crop: false });
    const reparsed = await readNbt(out);
    const blocks = reparsed.root.value.get('blocks') as any;
    const nbt = blocks.value[0].value.get('nbt') as any;
    const material = nbt.value.get('Material') as any;
    assert.ok(material, 'Material должен присутствовать после замены пары');
    assert.strictEqual((material.value.get('Name') as any).value, 'minecraft:planks');
  });

  it('удаляет копикат целиком, если все материалы на REMOVE', async () => {
    const slabNbt = compound([
      ['id', str('copycats:copycat_slab')],
      [
        'Item',
        compound([
          ['id', str('minecraft:bricks')],
          ['count', int(1)],
        ]),
      ],
      ['Material', compound([['Name', str('minecraft:bricks')]])],
    ]);
    const root = makeRoot(['copycats:copycat_slab'], [blockTag([0, 0, 0], 0, slabNbt)]);
    const parsed = await parse(root);
    const rules = new Map([['copycats:copycat_slab+minecraft:bricks', REMOVE]]);
    const out = await applyEdits(parsed, rules, { ...DEFAULT_SHAPE, crop: false });
    const reparsed = await readNbt(out);
    const blocks = reparsed.root.value.get('blocks') as any;
    assert.strictEqual(blocks.value.length, 0);
  });
});

describe('applyEdits: форма (crop)', () => {
  it('обрезает по крайним непустым блокам с отступами', async () => {
    const root = makeRoot(['minecraft:stone'], [blockTag([2, 0, 2], 0)]);
    const parsed = await parse(root);
    const out = await applyEdits(parsed, new Map(), { ...DEFAULT_SHAPE, crop: true, sides: 1, bottom: 1, top: 1 });
    const reparsed = await readNbt(out);
    const size = reparsed.root.value.get('size') as any;
    assert.deepStrictEqual([...size.value.map((t: any) => t.value)], [3, 3, 3]);
    const blocks = reparsed.root.value.get('blocks') as any;
    // блок сдвинут на (1,1,1)
    const pos = blocks.value[0].value.get('pos') as any;
    assert.deepStrictEqual([...pos.value.map((x: any) => x.value)], [1, 1, 1]);
  });
});

describe('schematicFromLibrary', () => {
  it('сохраняет неизменённые теги и данные', async () => {
    const root = makeRoot(['minecraft:stone'], [blockTag([0, 0, 0], 0)]);
    const parsed = await parse(root);
    const source = await writeNbt(root, true); // gzip
    const { replace, shape } = savedEdits({
      replace: [{ from: 'minecraft:stone', to: 'minecraft:stone' }],
      shape: {},
    });
    const out = await schematicFromLibrary(source, {
      replace: [...replace.entries()].map(([f, t]) => ({ from: f, to: t })),
      shape,
    });
    const reparsed = await readNbt(out);
    assert.strictEqual(reparsed.gzipped, true);
    assert.strictEqual((reparsed.root.value.get('DataVersion') as any).value, 3837);
    const blocks = reparsed.root.value.get('blocks') as any;
    assert.strictEqual(blocks.value.length, 1);
    assert.strictEqual(COPYCAT_BASE, 'create:copycat_base');
  });
});
