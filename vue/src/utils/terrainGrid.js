import { GRID_STEP, TERRAIN_TYPES } from '@/config/game';
import { bumpTerrain, getMapTiles } from '@/utils/worldConfig';

/**
 * Клеточная карта мира: создаётся под текущий размер карты.
 * По умолчанию вся территория — суша, сценарий заливает свою местность.
 */
let cells = [];
let gridTiles = 0;
let generation = 0;

const createRows = (tiles, type = TERRAIN_TYPES.LAND) =>
  Array.from({ length: tiles }, () => Array(tiles).fill(type));

// Сетка пересоздаётся при смене размера карты
const ensureGrid = () => {
  const tiles = getMapTiles();

  if (gridTiles === tiles && cells.length === tiles) return;

  gridTiles = tiles;
  cells = createRows(tiles);
  generation += 1;
};

// Поколение сетки: меняется при смене размера и при правках местности.
// По нему кэш поиска пути понимает, что сетку пора пересобрать
export const getTerrainGeneration = () => {
  ensureGrid();
  return generation;
};

const isInside = (column, row) => {
  ensureGrid();

  return column >= 0 && column < gridTiles && row >= 0 && row < gridTiles;
};

/**
 * Получает тип местности конкретной клетки.
 */
export const getTerrainCell = (column, row) => {
  if (!isInside(column, row)) return null;

  return cells[row][column];
};

/**
 * Изменяет тип местности конкретной клетки.
 */
export const setTerrainCell = (column, row, type) => {
  if (!isInside(column, row)) return false;
  if (cells[row][column] === type) return true;

  cells[row][column] = type;
  generation += 1;
  bumpTerrain();

  return true;
};

/**
 * Заливает всю карту одним типом местности.
 */
export const resetTerrain = (type = TERRAIN_TYPES.LAND) => {
  ensureGrid();

  cells = createRows(gridTiles, type);
  generation += 1;
  bumpTerrain();
};

/**
 * Заливает местность сценария: массив рядов из типов местности.
 * Рядов и клеток может быть меньше размера карты — остаток остаётся сушей.
 */
export const fillTerrain = (rows = []) => {
  ensureGrid();

  const next = createRows(gridTiles);

  rows.forEach((row, rowIndex) => {
    if (rowIndex >= gridTiles) return;

    row.forEach((type, columnIndex) => {
      if (columnIndex >= gridTiles) return;

      next[rowIndex][columnIndex] = type ?? TERRAIN_TYPES.LAND;
    });
  });

  cells = next;
  generation += 1;
  bumpTerrain();
};

/**
 * Местность в виде массива типов по рядам — для сохранения в сценарий.
 */
export const terrainRows = () => {
  ensureGrid();

  return cells.map((row) => [...row]);
};

/**
 * Преобразует мировые координаты в координаты клетки.
 */
export const worldToCell = (x, y) => {
  ensureGrid();

  const column = Math.floor((x + (gridTiles * GRID_STEP) / 2) / GRID_STEP);
  const row = Math.floor((y + (gridTiles * GRID_STEP) / 2) / GRID_STEP);

  return { column, row };
};

/**
 * Возвращает мировые координаты центра клетки.
 */
export const cellToWorld = (column, row) => {
  ensureGrid();

  return {
    x: -(gridTiles * GRID_STEP) / 2 + (column + 0.5) * GRID_STEP,
    y: -(gridTiles * GRID_STEP) / 2 + (row + 0.5) * GRID_STEP,
  };
};

/**
 * Получает тип местности по мировым координатам.
 */
export const getTerrainCellAt = (x, y) => {
  const { column, row } = worldToCell(x, y);

  return getTerrainCell(column, row);
};

/**
 * Проверяет, является ли клетка водной.
 */
export const isWaterCell = (column, row) =>
  getTerrainCell(column, row) === TERRAIN_TYPES.WATER;

/**
 * Получает границы всех водных клеток.
 * Возвращает только те стороны клеток, которые соприкасаются с сушей.
 */
export const getWaterCellEdges = () => {
  ensureGrid();

  const edges = [];

  for (let row = 0; row < gridTiles; row++) {
    for (let column = 0; column < gridTiles; column++) {
      if (!isWaterCell(column, row)) continue;

      const left = -(gridTiles * GRID_STEP) / 2 + column * GRID_STEP;
      const top = -(gridTiles * GRID_STEP) / 2 + row * GRID_STEP;
      const right = left + GRID_STEP;
      const bottom = top + GRID_STEP;

      if (!isWaterCell(column, row - 1)) {
        edges.push([[left, top], [right, top]]);
      }

      if (!isWaterCell(column + 1, row)) {
        edges.push([[right, top], [right, bottom]]);
      }

      if (!isWaterCell(column, row + 1)) {
        edges.push([[right, bottom], [left, bottom]]);
      }

      if (!isWaterCell(column - 1, row)) {
        edges.push([[left, bottom], [left, top]]);
      }
    }
  }

  return edges;
};

/**
 * Соединяет граничные отрезки водных клеток в замкнутые контуры.
 */
export const getWaterContours = () => {
  const edges = getWaterCellEdges();
  const contours = [];

  const pointKey = ([x, y]) => `${x},${y}`;

  const edgeMap = new Map();

  edges.forEach(([start, end]) => {
    const key = pointKey(start);

    if (!edgeMap.has(key)) {
      edgeMap.set(key, []);
    }

    edgeMap.get(key).push(end);
  });

  const usedEdges = new Set();

  edges.forEach(([start, end]) => {
    const firstKey = `${pointKey(start)}>${pointKey(end)}`;

    if (usedEdges.has(firstKey)) return;

    const contour = [start];
    let current = end;

    usedEdges.add(firstKey);

    while (pointKey(current) !== pointKey(start)) {
      contour.push(current);

      const nextPoints = edgeMap.get(pointKey(current)) || [];
      const next = nextPoints.find((point) => {
        const key = `${pointKey(current)}>${pointKey(point)}`;
        return !usedEdges.has(key);
      });

      if (!next) break;

      usedEdges.add(`${pointKey(current)}>${pointKey(next)}`);
      current = next;
    }

    if (pointKey(current) === pointKey(start)) {
      contours.push(contour);
    }
  });

  return contours;
};

