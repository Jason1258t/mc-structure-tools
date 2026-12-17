# mc-structure-tools

Чтение и редактирование NBT-структур Minecraft и обработка материалов схем.

Имя npm-пакета: `@jason1258t/mc-structure-tools`.

Пакет содержит чистую логику работы со схемами (.nbt): чтение/запись NBT без потерь, замены блоков и пар «копикат + материал», обрезку и площадку при экспорте, правки данных блок-сущностей копикатов. Изначально перенесён из ядра `tfc-core` (модули `nbt.ts`, `schematicFile.ts`, `copycatPairs.ts`, `schematicBlockFixes.ts`) как onafhankлый installable пакет.

## Установка

```bash
npm install @jason1258t/mc-structure-tools
```

Публикация пока не выполнена (флаг `private: true`). Перед первым выпуском флаг снимается задачей публикации (#876); до этого потребители продолжают использовать текущую реализацию.

## API

Точки входа (ESM, `exports`):

- `@jason1258t/mc-structure-tools` — `schematicFile`: загрузка схемы из библиотеки, применение замен и формы, экспорт `.nbt`.
- `@jason1258t/mc-structure-tools/nbt` — чтение и запись NBT (с/без gzip).
- `@jason1258t/mc-structure-tools/copycatPairs` — пары «копикат + материал», правила замен, решение материалов по клеткам.
- `@jason1258t/mc-structure-tools/schematicBlockFixes` — правки данных блок-сущностей копикатов, извлечение материалов.

### NBT (`./nbt`)

```ts
import { readNbt, writeNbt, writeNbtRaw, T, type NbtRoot, type Tag } from '@jason1258t/mc-structure-tools/nbt';

const parsed = await readNbt(bytes); // { root: NbtRoot, gzipped: boolean }
const raw = writeNbtRaw(root); // Uint8Array (без сжатия)
const gz = await writeNbt(root, true); // Uint8Array (gzip)
```

`readNbt` принимает сжатый gzip и обычный NBT, возвращает корень с сохранённым порядком ключей (`Compound = Map<string, Tag>`). Теги и данные не изменяются при чтении/записи, кроме явно правимых полей.

### Схема (`./schematicFile`)

```ts
import {
  schematicFromLibrary,
  applyEdits,
  savedEdits,
  Shape,
  DEFAULT_SHAPE,
  countBlocks,
  COPYCAT_BASE,
} from '@jason1258t/mc-structure-tools';

const { replace, shape } = savedEdits({
  replace: [{ from: 'minecraft:stone', to: 'minecraft:cobblestone' }],
  shape: { crop: true, sides: 1, top: 1 },
});

const out = await schematicFromLibrary(nbtBytes, { replace, shape });
// out — Uint8Array готового .nbt (та же gzip-метка, что у исходника)
```

`applyEdits(parsed, rules, shape)` cloning исходник в память, применяет пары копикатов по клеткам, затем обычные замены по палитре, и при `shape` — обрезку (`crop`), отступы (`sides`, `bottom`, `top`), очистку воздуха (`clearAir`) и площадку (`platform`). Исходный `parsed` не меняется.

### Пары копикатов (`./copycatPairs`)

Строка замен может быть парой `block+material` (например, `copycats:copycat_slab+minecraft:bricks`). `resolvePairs` применяет замены к клеткам схемы: блок копиката и материал каждого заполненного слота решаются правилами; материалы без своей пары берут обычную замену.

### Правки блок-сущностей (`./schematicBlockFixes`)

`fixBlockData(name, nbt)` убирает несовместимые данные копикатов (многосоставные Copycats+ с ключом `Material`, id `create:copycat` у одиночного копиката) и возвращает скорректированный `nbt` (или `null` — убрать данные). `replaceCopycatMaterials` заменяет материалы копиката в nbt блока с учётом предмета и типа (до/после 1.20.5).

## Лицензия

Наш код распространяется по [MIT](LICENSE). При переносе стороннего кода сохраняются его исходные лицензии и уведомления; их совместимость проверяется до публикации. Ресурсы Minecraft и модов в пакет не включаются.

Происхождение кода — [SOURCE.md](SOURCE.md).

## Разработка

```bash
npm ci            # установить зависимости
npm run build     # компилировать TypeScript в dist/
npm run check     # сборка + линтер + проверка форматирования
npm pack --dry-run  # проверить состав архива без публикации
```

Требуется Node.js >= 22. Сборка — `tsc`, линтер — `oxlint`, форматирование — `prettier`.

## Публикация

Пакет пока не опубликован (флаг `private: true` в `package.json`). Первый выпуск выполняется отдельной задачей публикации (#876):

1. Снять флаг `private: true` в `package.json`.
2. Убедиться, что `exports`, `files` и содержимое `npm pack --dry-run` корректны (архив содержит только `dist/`, `README.md`, `LICENSE`, `SOURCE.md`, `package.json`).
3. Проверить чистую установку tarball из `npm pack` в пустой папке.
4. Выполнить `npm publish` (публичный доступ и учётные данные — у задачи публикации #876).
5. Создать GitHub Release и тег версии.

Не публиковать placeholder-выпуски и не выпускать npm-пакет до проверки tarball-кандидата. До публикации существующие потребители продолжают работать без изменений.
