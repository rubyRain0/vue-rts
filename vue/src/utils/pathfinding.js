import {
  UNIT_RADIUS,
  TERRAIN_TYPES,
  MOVEMENT_TYPES,
  ATTACK_RANGE,
} from "@/config/game";
import { getTerrainAt } from "@/utils/terrain";
import { getMapSize } from "@/utils/worldConfig";
import { getTerrainGeneration } from "@/utils/terrainGrid";

// Шаг сетки поиска совпадает с радиусом юнита: клетка сетки - позиция центра юнита
const CELL = UNIT_RADIUS;

// Геометрия сетки зависит от размера карты и правок местности в редакторе,
// поэтому пересобирается, когда меняется размер карты или поколение местности
let GRID_LIMIT = 0;
let GRID_N = 0;
let GRID_CELLS = 0;
// Сколько узлов разрешено раскрыть одному поиску: недостижимая или очень
// далёкая цель не подвешивает кадр. Бюджет пропорционален площади сетки,
// поэтому покрытие карты одинаково при любом её размере
let MAX_EXPANSIONS = 0;

// Ключ текущей геометрии: размер карты и поколение местности
let gridKey = "";

// Сколько сторон цели может занять группа атакующих юнитов
export const ATTACK_SLOTS = 8;
// Минимальный шаг между точками вокруг цели, чтобы юниты не встали друг на друга
const ATTACK_MIN_GAP = UNIT_RADIUS * 2 + 6;

// Стоимость шага по прямой и по диагонали
const STEP_COST = 1;
const DIAGONAL_COST = Math.SQRT2;

const indexOf = (column, row) =>
  (row + GRID_LIMIT) * GRID_N + (column + GRID_LIMIT);
const columnOf = (index) => (index % GRID_N) - GRID_LIMIT;
const rowOf = (index) => Math.floor(index / GRID_N) - GRID_LIMIT;

// Маска воды: WATER[index] = 1 — клетка занята водой.
// Пересобирается вместе с сеткой, когда меняется местность
let WATER = null;

const canMoveOnTerrain = (x, y, movementType) => {
  const terrain = getTerrainAt(x, y);

  if (movementType === MOVEMENT_TYPES.WATER) {
    return terrain === TERRAIN_TYPES.WATER;
  }

  return terrain === TERRAIN_TYPES.LAND;
};

// Сетка непроходимых клеток: препятствия «запекаются» один раз на кадр,
// вместо перебора всех препятствий на каждом шаге поиска
let cachedObstacles = null;
let cachedGeometry = "";
let cachedGrids = { land: null, water: null };

const geometryOf = (obstacles) =>
  obstacles
    .map(
      (obstacle) =>
        `${obstacle.position.x},${obstacle.position.y},` +
        `${obstacle.width ?? obstacle.size},${obstacle.height ?? obstacle.size}`,
    )
    .join(";");

const buildGrid = (obstacles, movementType) => {
  const grid = new Uint8Array(GRID_CELLS);
  const isWater = movementType === MOVEMENT_TYPES.WATER;

  for (let index = 0; index < GRID_CELLS; index++) {
    if (WATER[index] !== (isWater ? 1 : 0)) grid[index] = 1;
  }

  obstacles.forEach((obstacle) => {
    const halfWidth = (obstacle.width ?? obstacle.size) / 2 + UNIT_RADIUS;
    const halfHeight = (obstacle.height ?? obstacle.size) / 2 + UNIT_RADIUS;

    const fromColumn = Math.max(
      -GRID_LIMIT,
      Math.ceil((obstacle.position.x - halfWidth) / CELL),
    );
    const toColumn = Math.min(
      GRID_LIMIT,
      Math.floor((obstacle.position.x + halfWidth) / CELL),
    );
    const fromRow = Math.max(
      -GRID_LIMIT,
      Math.ceil((obstacle.position.y - halfHeight) / CELL),
    );
    const toRow = Math.min(
      GRID_LIMIT,
      Math.floor((obstacle.position.y + halfHeight) / CELL),
    );

    for (let row = fromRow; row <= toRow; row++) {
      for (let column = fromColumn; column <= toColumn; column++) {
        grid[indexOf(column, row)] = 1;
      }
    }
  });

  return grid;
};

const gridFor = (obstacles, movementType) => {
  if (obstacles !== cachedObstacles) {
    const geometry = geometryOf(obstacles);

    // Геометрия изменилась (снесли постройку, выработали объект) - пересобираем
    if (geometry !== cachedGeometry) cachedGrids = { land: null, water: null };

    cachedGeometry = geometry;
    cachedObstacles = obstacles;
  }

  const key = movementType === MOVEMENT_TYPES.WATER ? "water" : "land";

  if (!cachedGrids[key]) cachedGrids[key] = buildGrid(obstacles, movementType);

  return cachedGrids[key];
};

// Ближайшая проходимая клетка: юнит может стоять вплотную к препятствию
const nearestFreeCell = (grid, startColumn, startRow) => {
  const column = Math.max(-GRID_LIMIT, Math.min(GRID_LIMIT, startColumn));
  const row = Math.max(-GRID_LIMIT, Math.min(GRID_LIMIT, startRow));

  if (!grid[indexOf(column, row)]) return { column, row };

  for (let radius = 1; radius <= 6; radius++) {
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) {
        if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;

        const nextColumn = column + dx;
        const nextRow = row + dy;

        if (
          Math.abs(nextColumn) > GRID_LIMIT ||
          Math.abs(nextRow) > GRID_LIMIT
        ) {
          continue;
        }

        if (!grid[indexOf(nextColumn, nextRow)]) {
          return { column: nextColumn, row: nextRow };
        }
      }
    }
  }

  return null;
};

// Двоичная куча приоритетов. Узлы хранятся по индексу клетки, а position
// знает место узла в куче, поэтому повторные добавления не копятся.
// Буферы пересоздаются вместе с сеткой: их размер зависит от размера карты
let gScore = null;
let cameFrom = null;
let visited = null;
let heapPosition = null;
let heapNode = null;
let heapScore = null;
let heapSize = 0;

const resizeBuffers = () => {
  gScore = new Float64Array(GRID_CELLS);
  cameFrom = new Int32Array(GRID_CELLS);
  visited = new Uint8Array(GRID_CELLS);
  heapPosition = new Int32Array(GRID_CELLS);
  heapNode = new Int32Array(GRID_CELLS);
  heapScore = new Float64Array(GRID_CELLS);
  heapSize = 0;
};

// Пересобирает геометрию сетки и маску воды, если изменился размер карты
// или местность. Клетка сетки — позиция центра юнита
const rebuildGrid = () => {
  const key = `${getMapSize()}:${getTerrainGeneration()}`;

  if (WATER && key === gridKey) return;

  gridKey = key;
  GRID_LIMIT = Math.floor((getMapSize() / 2 - UNIT_RADIUS) / CELL);
  GRID_N = GRID_LIMIT * 2 + 1;
  GRID_CELLS = GRID_N * GRID_N;
  // 0.4 от площади сетки: тот же запас раскрытия, что и при 30x30
  MAX_EXPANSIONS = Math.max(2000, Math.min(12000, Math.round(GRID_CELLS * 0.4)));

  const mask = new Uint8Array(GRID_CELLS);

  for (let row = -GRID_LIMIT; row <= GRID_LIMIT; row++) {
    for (let column = -GRID_LIMIT; column <= GRID_LIMIT; column++) {
      mask[indexOf(column, row)] =
        getTerrainAt(column * CELL, row * CELL) === TERRAIN_TYPES.WATER ? 1 : 0;
    }
  }

  WATER = mask;
  resizeBuffers();

  // Препятствия запекаются в сетку заново: прежние гриды недействительны
  cachedObstacles = null;
  cachedGeometry = "";
  cachedGrids = { land: null, water: null };
};

const ensureGrid = () => {
  if (WATER) {
    // Дешёвая проверка на каждом поиске: ключ считается только при смене
    if (`${getMapSize()}:${getTerrainGeneration()}` === gridKey) return;
  }

  rebuildGrid();
};

const heapSwap = (a, b) => {
  const node = heapNode[a];
  const score = heapScore[a];

  heapNode[a] = heapNode[b];
  heapScore[a] = heapScore[b];
  heapNode[b] = node;
  heapScore[b] = score;

  heapPosition[heapNode[a]] = a;
  heapPosition[heapNode[b]] = b;
};

const heapPush = (node, score) => {
  let index = heapPosition[node];

  if (index === -1) {
    index = heapSize++;
    heapNode[index] = node;
    heapPosition[node] = index;
  }

  heapScore[index] = score;

  while (index > 0) {
    const parent = (index - 1) >> 1;

    if (heapScore[parent] <= heapScore[index]) break;

    heapSwap(index, parent);
    index = parent;
  }
};

const heapPop = () => {
  const top = heapNode[0];
  heapPosition[top] = -1;
  heapSize -= 1;

  if (heapSize > 0) {
    heapNode[0] = heapNode[heapSize];
    heapScore[0] = heapScore[heapSize];
    heapPosition[heapNode[0]] = 0;

    let index = 0;

    for (;;) {
      const left = index * 2 + 1;
      const right = left + 1;
      let smallest = index;

      if (left < heapSize && heapScore[left] < heapScore[smallest]) {
        smallest = left;
      }

      if (right < heapSize && heapScore[right] < heapScore[smallest]) {
        smallest = right;
      }

      if (smallest === index) break;

      heapSwap(index, smallest);
      index = smallest;
    }
  }

  return top;
};

const DIRECTIONS = [
  [0, -1, STEP_COST],
  [0, 1, STEP_COST],
  [-1, 0, STEP_COST],
  [1, 0, STEP_COST],
  [-1, -1, DIAGONAL_COST],
  [1, -1, DIAGONAL_COST],
  [-1, 1, DIAGONAL_COST],
  [1, 1, DIAGONAL_COST],
];

// Оценка остатка пути: диагональный шаг дороже прямого
const heuristic = (fromColumn, fromRow, toColumn, toRow) => {
  const dx = Math.abs(toColumn - fromColumn);
  const dy = Math.abs(toRow - fromRow);

  return (
    STEP_COST * (dx + dy) +
    (DIAGONAL_COST - 2 * STEP_COST) * Math.min(dx, dy)
  );
};

const reconstruct = (goalIndex) => {
  const cells = [];
  let index = goalIndex;

  while (index !== -1) {
    cells.push({ column: columnOf(index), row: rowOf(index) });
    index = cameFrom[index];
  }

  return cells.reverse();
};

// Поиск пути по сетке: A* с двоичной кучей и общим бюджетом раскрытия узлов
const search = (grid, start, goal) => {
  const startIndex = indexOf(start.column, start.row);
  const goalIndex = indexOf(goal.column, goal.row);

  if (startIndex === goalIndex) return [start];

  gScore.fill(Infinity);
  cameFrom.fill(-1);
  visited.fill(0);
  heapPosition.fill(-1);
  heapSize = 0;

  gScore[startIndex] = 0;
  heapPush(
    startIndex,
    heuristic(start.column, start.row, goal.column, goal.row),
  );

  let expansions = 0;

  while (heapSize > 0) {
    const current = heapPop();

    if (visited[current]) continue;
    visited[current] = 1;

    if (current === goalIndex) return reconstruct(current);

    expansions += 1;
    if (expansions > MAX_EXPANSIONS) return null;

    const column = columnOf(current);
    const row = rowOf(current);

    for (let direction = 0; direction < DIRECTIONS.length; direction++) {
      const [dx, dy, cost] = DIRECTIONS[direction];
      const nextColumn = column + dx;
      const nextRow = row + dy;

      if (
        Math.abs(nextColumn) > GRID_LIMIT ||
        Math.abs(nextRow) > GRID_LIMIT
      ) {
        continue;
      }

      const nextIndex = indexOf(nextColumn, nextRow);

      if (grid[nextIndex] === 1 || visited[nextIndex]) continue;

      // Не разрешаем проходить по диагонали через углы препятствий
      if (dx !== 0 && dy !== 0) {
        if (
          grid[indexOf(column + dx, row)] === 1 ||
          grid[indexOf(column, row + dy)] === 1
        ) {
          continue;
        }
      }

      const tentative = gScore[current] + cost;

      if (tentative >= gScore[nextIndex]) continue;

      gScore[nextIndex] = tentative;
      cameFrom[nextIndex] = current;
      heapPush(
        nextIndex,
        tentative + heuristic(nextColumn, nextRow, goal.column, goal.row),
      );
    }
  }

  return null;
};

// Прямая видимость по сетке: проверяем только клетки вдоль отрезка
const hasLineOfSight = (grid, from, to) => {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const steps = Math.max(1, Math.ceil(distance / (CELL / 2)));

  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    const column = Math.round((from.x + (to.x - from.x) * t) / CELL);
    const row = Math.round((from.y + (to.y - from.y) * t) / CELL);

    if (Math.abs(column) > GRID_LIMIT || Math.abs(row) > GRID_LIMIT) {
      return false;
    }

    if (grid[indexOf(column, row)] === 1) return false;
  }

  return true;
};

const cellToWorld = (cell) => ({ x: cell.column * CELL, y: cell.row * CELL });

const smoothPath = (start, cells, grid) => {
  if (!cells || cells.length === 0) return [];

  const points = [start, ...cells.map(cellToWorld)];
  const result = [];

  let anchor = 0;

  while (anchor < points.length - 1) {
    let far = anchor + 1;

    for (let index = points.length - 1; index > anchor + 1; index--) {
      if (hasLineOfSight(grid, points[anchor], points[index])) {
        far = index;
        break;
      }
    }

    result.push(points[far]);
    anchor = far;
  }

  return result;
};

const aabb = (b) => {
  const width = b.width ?? b.size;
  const height = b.height ?? b.size;

  return {
    left: b.position.x - width / 2,
    right: b.position.x + width / 2,
    top: b.position.y - height / 2,
    bottom: b.position.y + height / 2,
  };
};

export const collidesWithBuildings = (x, y, r, buildings) => {
  return buildings.some((b) => {
    const a = aabb(b);

    const cx = Math.max(a.left, Math.min(x, a.right));
    const cy = Math.max(a.top, Math.min(y, a.bottom));

    const dx = x - cx;
    const dy = y - cy;

    return dx * dx + dy * dy < r * r;
  });
};

export const buildPath = (
  start,
  target,
  obstacles,
  radius = UNIT_RADIUS,
  movementType = MOVEMENT_TYPES.LAND,
) => {
  // Сетка пересобирается, если сменился размер карты или местность
  ensureGrid();

  // Цель на недоступной местности - пути нет
  if (!canMoveOnTerrain(target.x, target.y, movementType)) return [];

  const grid = gridFor(obstacles, movementType);

  // Прямая видимость: путь не нужен
  if (hasLineOfSight(grid, start, target)) {
    return [{ x: target.x, y: target.y }];
  }

  const startCell = nearestFreeCell(
    grid,
    Math.round(start.x / CELL),
    Math.round(start.y / CELL),
  );

  const goalCell = nearestFreeCell(
    grid,
    Math.round(target.x / CELL),
    Math.round(target.y / CELL),
  );

  if (!startCell || !goalCell) return [];

  const cells = search(grid, startCell, goalCell);

  if (!cells) return [];

  return smoothPath(start, cells, grid);
};

// Точка на кольце вокруг цели: с неё юнит достаёт цель
const slotPointOf = (target, halfWidth, halfHeight, angle) => ({
  x: target.position.x + Math.cos(angle) * halfWidth,
  y: target.position.y + Math.sin(angle) * halfHeight,
});

// Путь к цели атаки.
// Вокруг цели строится кольцо из слотов (точек, откуда юнит достаёт цель),
// каждый юнит занимает свою сторону: занятые слоты передаются в occupied.
// Возвращает { path, slot }, где slot - занятая юнитом сторона цели.
export const buildAttackPath = (
  start,
  target,
  obstacles,
  movementType,
  targetType,
  options = {},
) => {
  ensureGrid();

  const requestedSlots = Math.max(1, Math.floor(options.slots ?? ATTACK_SLOTS));
  const occupied = options.occupied ?? [];

  const width =
    targetType === "unit" ? UNIT_RADIUS * 2 : (target.width ?? target.size);

  const height =
    targetType === "unit" ? UNIT_RADIUS * 2 : (target.height ?? target.size);

  // Кольцо точек вокруг цели строго на дистанции атаки:
  // дальше — юнит не достанет цель, ближе — упрётся в саму цель
  const halfWidth = width / 2 + ATTACK_RANGE;
  const halfHeight = height / 2 + ATTACK_RANGE;

  // Сколько точек помещается вокруг цели, чтобы юниты не встали друг на друга
  const perimeter = Math.PI * (halfWidth + halfHeight);
  const capacity = Math.max(1, Math.floor(perimeter / ATTACK_MIN_GAP));
  const slotCount = Math.min(requestedSlots, capacity);

  // Направление от цели на юнита: с этой стороны начинаем искать свободный слот
  const naturalAngle = Math.atan2(
    (start.y - target.position.y) / halfHeight,
    (start.x - target.position.x) / halfWidth,
  );

  const slots = [];

  for (let slot = 0; slot < slotCount; slot++) {
    const angle = (slot / slotCount) * Math.PI * 2;

    slots.push({
      slot,
      angle,
      delta: Math.abs(
        Math.atan2(
          Math.sin(angle - naturalAngle),
          Math.cos(angle - naturalAngle),
        ),
      ),
    });
  }

  // Ближайшие по направлению стороны цели проверяем первыми
  slots.sort((a, b) => a.delta - b.delta);

  const grid = gridFor(obstacles, movementType);

  const isBlocked = (point) => {
    const column = Math.round(point.x / CELL);
    const row = Math.round(point.y / CELL);

    if (Math.abs(column) > GRID_LIMIT || Math.abs(row) > GRID_LIMIT) return true;

    return grid[indexOf(column, row)] === 1;
  };

  let fallback = null;
  const needsSearch = [];

  // Первый проход - только по прямой видимости: полный поиск нужен редко
  for (let index = 0; index < slots.length; index++) {
    const candidate = slots[index];
    const point = slotPointOf(target, halfWidth, halfHeight, candidate.angle);

    if (isBlocked(point)) continue;

    const free = !occupied.includes(candidate.slot);

    if (hasLineOfSight(grid, start, point)) {
      if (free) {
        return { path: [{ x: point.x, y: point.y }], slot: candidate.slot };
      }

      // Сторона занята, но дойти можно по прямой - это запасной вариант
      if (!fallback) {
        fallback = { path: [{ x: point.x, y: point.y }], slot: candidate.slot };
      }

      continue;
    }

    needsSearch.push({ slot: candidate.slot, point, free });
  }

  // Полный поиск - не больше двух сторон, свободные в приоритете
  needsSearch.sort((a, b) => Number(b.free) - Number(a.free));

  const attempts = needsSearch.slice(0, 2);

  for (let index = 0; index < attempts.length; index++) {
    const { slot, point, free } = attempts[index];

    const path = buildPath(start, point, obstacles, UNIT_RADIUS, movementType);

    if (path.length === 0) continue;

    if (free) return { path, slot };

    if (!fallback) fallback = { path, slot };
  }

  return fallback ?? { path: [], slot: null };
};