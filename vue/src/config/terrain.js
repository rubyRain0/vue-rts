import { DEFAULT_MAP_TILES, TERRAIN_TYPES } from '@/config/game';

// Контур центрального озера встроенных сценариев.
// Формат: [строка, начальная колонка, конечная колонка].
const LAKE_ROW_RANGES = [
  [8, 11, 19],
  [9, 9, 21],
  [10, 8, 22],
  [11, 7, 22],
  [12, 7, 23],
  [13, 7, 23],
  [14, 6, 23],
  [15, 6, 23],
  [16, 6, 23],
  [17, 7, 23],
  [18, 7, 22],
  [19, 8, 22],
  [20, 9, 21],
  [21, 11, 19],
];

/**
 * Местность встроенных сценариев: суша с озером в центре.
 * Хранится рядами типов местности — редактор пишет такие же ряды.
 */
export const LAKE_TERRAIN = (() => {
  const rows = Array.from({ length: DEFAULT_MAP_TILES }, () =>
    Array(DEFAULT_MAP_TILES).fill(TERRAIN_TYPES.LAND),
  );

  LAKE_ROW_RANGES.forEach(([row, start, end]) => {
    for (let column = start; column <= end; column++) {
      rows[row][column] = TERRAIN_TYPES.WATER;
    }
  });

  return rows;
})();
