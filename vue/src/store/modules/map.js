import {
  UNIT_STATS,
  UNIT_RADIUS,
  ATTACK_RANGE,
  GATHER_RANGE,
  UNIT_TYPES,
  EDGE_PADDING,
  GRID_STEP,
  BUILDING_TYPES,
  TERRAIN_TYPES,
  GROUP_LIST,
  MOVEMENT_TYPES,
  RESOURCE_KINDS,
  MARKET_DEFINITION,
  resourceTypeById,
  resourceKindById,
} from "@/config/game";
import { getMapSize, setMapTiles } from "@/utils/worldConfig";
import { fillTerrain } from "@/utils/terrainGrid";
import { getTerrainAt } from "@/utils/terrain";
import { buildPath, buildAttackPath, ATTACK_SLOTS } from "@/utils/pathfinding";
import { defaultRelations, normalizeScenario } from "@/utils/scenario";
import {
  emptyStock,
  groupStockTotals,
  canAfford,
  missingResources,
  costLabel,
  splitPayment,
  groupStorages,
  distributeToStorages,
} from "@/utils/economy";
import { useIsoMath } from "@/composables/useIsoMath";

const { worldToScreen } = useIsoMath();

// Границы мира: карта квадратная, её размер задаётся сценарием
const worldLimit = () => getMapSize() / 2 - UNIT_RADIUS - EDGE_PADDING;
const clamp = (v) => {
  const limit = worldLimit();

  return Math.max(-limit, Math.min(limit, v));
};

// Пауза перед повторным поиском пути к цели атаки, если путь найти не удалось
const REPATH_DELAY = 0.4;
// Минимальная дистанция между центрами юнитов: юниты не должны слипаться
const UNIT_MIN_DISTANCE = UNIT_RADIUS * 2 + 2;
// Сколько путей разрешено посчитать за кадр
const PATH_REQUESTS_PER_FRAME = 2;
// Сколько секунд без прогресса означают, что юнит застрял
const STUCK_TIMEOUT = 1.2;
// Сколько раз можно перепроложить путь к цели, прежде чем отменить приказ
const STUCK_ATTEMPTS = 3;

const buildingType = (type) => BUILDING_TYPES.find((b) => b.type === type);
// Описание типа юнита по его id: 'swordsman', 'worker' и т.д.
const unitTypeByType = (type) =>
  Object.values(UNIT_TYPES).find((item) => item.type === type);

// Подпись группы: фракции приходят из сценария, неизвестная даёт нейтральную
const groupLabelOf = (groups, id) =>
  (groups.find((group) => group.id === id) ?? GROUP_LIST[0]).label;

let nextUnitId = 1;
let nextBuildingId = 1;
let nextResourceId = 1;
let nextMarketId = 1;

const unit = (
  tileX,
  tileY,
  group = "group1",
  movementType = MOVEMENT_TYPES.LAND,
  unitType = UNIT_TYPES.SWORDSMAN,
) => ({
  id: nextUnitId++,
  position: { x: tileX * GRID_STEP, y: tileY * GRID_STEP },
  direction: "s",
  target: null,
  path: [],
  pathIndex: 0,
  targetQueue: [],
  // Текущая цель атаки и занятая юнитом сторона цели
  attackTarget: null,
  attackSlot: null,
  attackTimer: 0,
  marketTarget: null,
  marketSlot: null,
  // Добыча: объект, на котором работает рабочий, занятая сторона объекта,
  // накопленное время до следующей единицы и груз в руках
  gatherTarget: null,
  gatherSlot: null,
  gatherTimer: 0,
  gatherDepotId: null,
  gatherDepotSlot: null,
  carryKind: null,
  carryAmount: 0,
  // Ручная отправка на склад с неполным грузом
  forceDeliver: false,
  // Задержка перед повторным поиском пути к цели атаки
  repathTimer: 0,
  // Путь по приказу считается в бюджете кадра, а не в момент приказа
  pathPending: false,
  // Слежение за прогрессом: если юнит не двигается, приказ снимается
  moveTimer: 0,
  waypointIndex: -1,
  waypointDistance: 0,
  stuckCount: 0,
  group,
  movementType,
  ...UNIT_STATS,
  ...unitType,
  maxHp: unitType.hp,
  damagedAt: null,
  screen: { x: 0, y: 0 },
});

const getBuildingDimensions = (type) => ({
  width: (type.width ?? type.size) * GRID_STEP,
  height: (type.height ?? type.size) * GRID_STEP,
});

const snapToGrid = (world, type) => {
  const width = type.width ?? type.size;
  const height = type.height ?? type.size;

  return {
    x: (Math.floor(world.x / GRID_STEP) + width / 2) * GRID_STEP,
    y: (Math.floor(world.y / GRID_STEP) + height / 2) * GRID_STEP,
  };
};

// Объект с ресурсами (лес, камень, руда, золото).
// amount уменьшается при добыче, maxAmount нужен для полоски остатка.
const resource = (tileX, tileY, definition) => {
  const world = { x: tileX * GRID_STEP, y: tileY * GRID_STEP };
  const width = (definition.width ?? definition.size) * GRID_STEP;
  const height = (definition.height ?? definition.size) * GRID_STEP;

  return {
    id: "r" + nextResourceId++,
    type: definition.type,
    label: definition.label,
    yields: definition.yields,
    position: snapToGrid(world, definition),
    size: definition.size ? definition.size * GRID_STEP : undefined,
    width,
    height,
    amount: definition.amount,
    maxAmount: definition.amount,
  };
};

const market = (tileX, tileY) => {
  const width = MARKET_DEFINITION.size * GRID_STEP;
  const position = snapToGrid(
    { x: tileX * GRID_STEP, y: tileY * GRID_STEP },
    MARKET_DEFINITION,
  );

  return {
    id: "m" + nextMarketId++,
    type: MARKET_DEFINITION.type,
    label: MARKET_DEFINITION.label,
    position,
    size: width,
    width,
    height: width,
  };
};

// Сколько единиц ресурсов уже лежит на складе
const storedTotal = (building) =>
  RESOURCE_KINDS.reduce(
    (sum, kind) => sum + (building.stock?.[kind.id] ?? 0),
    0,
  );

// Цена постройки для группы. Склад бесплатен, если у группы не осталось
// ни одного склада: иначе после потери последнего склада группа
// не смогла бы восстановиться - ни добычу сдать, ни новый склад поставить
const buildCostOf = (state, group, definition) => {
  if (
    definition.type === "storage" &&
    groupStorages(state.buildings, group).length === 0
  ) {
    return {};
  }

  return definition.cost ?? {};
};

// Препятствия для движения, спавна и стройки: постройки, ресурсы и рынки
const collectObstacles = (state) => [
  ...state.buildings,
  ...state.resources,
  ...state.markets,
];

const computeFormationSlots = (center, count) => {
  const SPACING = UNIT_RADIUS * 2 + 6;

  if (count === 1) return [{ x: center.x, y: center.y }];

  const side = Math.ceil(Math.sqrt(count));
  const offset = (side - 1) / 2;
  const slots = [];

  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / side);
    const col = i % side;
    slots.push({
      x: center.x + (col - offset) * SPACING,
      y: center.y + (row - offset) * SPACING,
    });
  }

  return slots;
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

const collidesWithBuildings = (x, y, r, buildings) => {
  return buildings.some((b) => {
    const a = aabb(b);
    const cx = Math.max(a.left, Math.min(x, a.right));
    const cy = Math.max(a.top, Math.min(y, a.bottom));
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy < r * r;
  });
};

const hasLineOfSight = (x1, y1, x2, y2, buildings, radius) => {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(1, Math.ceil(dist / (radius / 2)));

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;

    if (collidesWithBuildings(x, y, radius, buildings)) return false;
  }

  return true;
};

const resolveCollisions = (x, y, r, buildings) => {
  let position = { x, y };

  buildings.forEach((b) => {
    const a = aabb(b);
    const cx = Math.max(a.left, Math.min(position.x, a.right));
    const cy = Math.max(a.top, Math.min(position.y, a.bottom));
    const dx = position.x - cx;
    const dy = position.y - cy;
    const d2 = dx * dx + dy * dy;

    if (d2 >= r * r) return;

    if (d2 > 0.0001) {
      const d = Math.sqrt(d2);
      position = { x: cx + (dx / d) * r, y: cy + (dy / d) * r };
      return;
    }

    const dl = position.x - a.left;
    const dr = a.right - position.x;
    const dt = position.y - a.top;
    const db = a.bottom - position.y;
    const m = Math.min(dl, dr, dt, db);

    if (m === dl) position = { ...position, x: a.left - r };
    else if (m === dr) position = { ...position, x: a.right + r };
    else if (m === dt) position = { ...position, y: a.top - r };
    else position = { ...position, y: a.bottom + r };
  });

  return position;
};

// Может ли юнит стоять в точке по правилам местности
const canUnitStandAt = (x, y, movementType) => {
  const terrain = getTerrainAt(x, y);

  if (movementType === MOVEMENT_TYPES.WATER) {
    return terrain === TERRAIN_TYPES.WATER;
  }

  return terrain === TERRAIN_TYPES.LAND;
};

// Аккуратно сдвигаем юнита, не заталкивая его в постройку, за границу карты
// или на недоступную для него местность
const pushUnit = (unit, dx, dy, buildings) => {
  if (!dx && !dy) return;

  const x = clamp(unit.position.x + dx);
  const y = clamp(unit.position.y + dy);

  const fixed = resolveCollisions(x, y, UNIT_RADIUS, buildings);
  const nextX = clamp(fixed.x);
  const nextY = clamp(fixed.y);

  if (!canUnitStandAt(nextX, nextY, unit.movementType)) return;

  unit.position.x = nextX;
  unit.position.y = nextY;
};

// Юнит занят делом (идёт, атакует или добывает): его не должны тормозить стоящие
const isBusy = (u) =>
  Boolean(u.target || u.attackTarget || u.gatherTarget || u.marketTarget);

// Расталкивание пары: расходится в основном тот, кто стоит без дела,
// поэтому идущий отряд не дёргается
const separatePair = (a, b, buildings) => {
  // Наземные и водные юниты не пересекаются: мост проходит над водой
  if (a.movementType !== b.movementType) return;

  let dx = b.position.x - a.position.x;
  let dy = b.position.y - a.position.y;
  let distance = Math.hypot(dx, dy);

  if (distance >= UNIT_MIN_DISTANCE) return;

  if (distance < 0.0001) {
    // Центры совпали — расходимся в стабильном для пары направлении
    const angle = (((a.id * 37 + b.id * 91) % 360) * Math.PI) / 180;

    dx = Math.cos(angle);
    dy = Math.sin(angle);
    distance = 1;
  }

  // Перекрытие снимаем за один шаг: иначе пары «дрожат» несколько кадров
  const overlap = UNIT_MIN_DISTANCE - distance;
  const pushX = (dx / distance) * overlap;
  const pushY = (dy / distance) * overlap;

  const aBusy = isBusy(a);
  const bBusy = isBusy(b);

  if (aBusy && !bBusy) {
    pushUnit(b, pushX, pushY, buildings);
    return;
  }

  if (bBusy && !aBusy) {
    pushUnit(a, -pushX, -pushY, buildings);
    return;
  }

  pushUnit(a, -pushX / 2, -pushY / 2, buildings);
  pushUnit(b, pushX / 2, pushY / 2, buildings);
};

// Юниты не должны слипаться в одну точку.
// Пары ищем по сетке окрестностей, а не полным перебором всех со всеми
const separateUnits = (units, buildings) => {
  const CELL_SIZE = UNIT_MIN_DISTANCE;
  const keyOf = (column, row, movementType) =>
    `${column}:${row}:${movementType}`;

  for (let iteration = 0; iteration < 2; iteration++) {
    const buckets = new Map();

    units.forEach((u) => {
      const key = keyOf(
        Math.floor(u.position.x / CELL_SIZE),
        Math.floor(u.position.y / CELL_SIZE),
        u.movementType,
      );

      const bucket = buckets.get(key);

      if (bucket) bucket.push(u);
      else buckets.set(key, [u]);
    });

    units.forEach((a) => {
      const column = Math.floor(a.position.x / CELL_SIZE);
      const row = Math.floor(a.position.y / CELL_SIZE);

      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = buckets.get(
            keyOf(column + dx, row + dy, a.movementType),
          );
          if (!bucket) continue;

          bucket.forEach((b) => {
            // Пару обрабатываем один раз: со стороны юнита с меньшим id
            if (b.id <= a.id) return;

            separatePair(a, b, buildings);
          });
        }
      }
    });
  }
};

// Стороны цели, которые уже заняты другими атакующими
const attackSlotsOf = (units, targetId, excludeId) =>
  units
    .filter(
      (other) =>
        other.id !== excludeId &&
        other.attackTarget &&
        other.attackTarget.id === targetId &&
        other.attackSlot !== null &&
        other.attackSlot !== undefined,
    )
    .map((other) => other.attackSlot);

// Габариты цели на земле: юнит — круг, объект — прямоугольник
const targetWidthOf = (target, targetType) =>
  targetType === "unit" ? UNIT_RADIUS * 2 : (target.width ?? target.size);

const targetHeightOf = (target, targetType) =>
  targetType === "unit" ? UNIT_RADIUS * 2 : (target.height ?? target.size);

// Расстояние от юнита до прямоугольника цели
const distanceToObject = (position, target, targetType) => {
  const dx = Math.max(
    Math.abs(position.x - target.position.x) -
    targetWidthOf(target, targetType) / 2,
    0,
  );

  const dy = Math.max(
    Math.abs(position.y - target.position.y) -
    targetHeightOf(target, targetType) / 2,
    0,
  );

  return Math.hypot(dx, dy);
};

// Объект добычи рабочего и фаза рейса:
// deliver - груз полон, объект выработан или рабочий отправлен на склад вручную
const gatherPhaseOf = (state, u) => {
  const resource = u.gatherTarget
    ? (state.resources.find((item) => item.id === u.gatherTarget.id) ?? null)
    : null;

  const deliver =
    u.forceDeliver ||
    u.carryAmount >= u.carryCapacity ||
    !resource ||
    resource.amount <= 0;

  return { resource, deliver };
};

// Склад, куда рабочий относит добычу: ближайший склад своей группы,
// в котором есть свободное место. Заполненные склады не выбираются:
// рабочий ждёт на месте, пока место не освободится
const findGatherDepot = (state, u) => {
  const depots = state.buildings.filter(
    (b) =>
      b.storage && b.group === u.group && storedTotal(b) < (b.capacity ?? 0),
  );

  if (depots.length === 0) return null;

  const distanceOf = (b) => distanceToObject(u.position, b, "building");

  return [...depots].sort((a, b) => distanceOf(a) - distanceOf(b))[0];
};

// Путь к объекту добычи или к складу: рабочие занимают разные стороны объекта
const plotGatherPath = (u, target, targetType, obstacles, state) => {
  // Сторона у ресурса и сторона у склада запоминаются раздельно
  const slotField =
    targetType === "resource" ? "gatherSlot" : "gatherDepotSlot";

  const partners = state.units.filter((other) => {
    if (other.id === u.id || !other.gatherer) return false;

    return targetType === "resource"
      ? other.gatherTarget?.id === target.id
      : other.gatherDepotId === target.id;
  });

  const { path, slot } = buildAttackPath(
    u.position,
    target,
    obstacles,
    u.movementType,
    targetType,
    {
      slots: Math.max(ATTACK_SLOTS, partners.length + 1),
      occupied: partners
        .map((other) => other[slotField])
        .filter((value) => value !== null && value !== undefined),
    },
  );

  u.path = path;
  u.pathIndex = 0;
  u[slotField] = slot;
  u.target = path.length > 0 ? path[path.length - 1] : null;
  // Объект недостижим — не ищем путь заново каждый кадр
  u.repathTimer = path.length > 0 ? 0 : REPATH_DELAY;
};

// Сброс задания добычи: рабочий снова свободен
const clearGather = (u) => {
  u.gatherTarget = null;
  u.gatherSlot = null;
  u.gatherTimer = 0;
  u.gatherDepotId = null;
  u.gatherDepotSlot = null;
  u.carryKind = null;
  u.carryAmount = 0;
  u.forceDeliver = false;
};

// Приказ идти или атаковать отменяет рейс, набранный груз остаётся у рабочего
const stopGather = (u) => {
  if (!u.gatherTarget && !u.forceDeliver) return;

  u.gatherTarget = null;
  u.gatherSlot = null;
  u.gatherTimer = 0;
  u.gatherDepotId = null;
  u.gatherDepotSlot = null;
  u.forceDeliver = false;
};

// Текущее занятие рабочего для панели характеристик
const gatherTaskLabel = (state, u) => {
  if (!u.gatherTarget && !u.forceDeliver) return "Нет";

  const { resource, deliver } = gatherPhaseOf(state, u);

  if (deliver) {
    if (u.carryAmount <= 0) return "Нет";

    // Склада нет вовсе или все склады заполнены: рабочий ждёт на месте
    if (groupStorages(state.buildings, u.group).length === 0) {
      return "Нет склада";
    }

    return findGatherDepot(state, u) ? "Несёт на склад" : "Склады заполнены";
  }

  return `Добывает: ${resource.label}`;
};

const findSpawnPosition = (building, buildings, units) => {
  const half = building.size / 2;
  const distance = half + UNIT_RADIUS + 4;

  // Сначала проверяем стороны здания, затем диагонали.
  const offsets = [
    [distance, 0],
    [-distance, 0],
    [0, distance],
    [0, -distance],
    [distance, distance],
    [-distance, distance],
    [distance, -distance],
    [-distance, -distance],
  ];

  for (const [dx, dy] of offsets) {
    const x = building.position.x + dx;
    const y = building.position.y + dy;

    // Не выходим за границы карты.
    if (Math.abs(x) > worldLimit() || Math.abs(y) > worldLimit()) continue;
    // Не создаём юнита внутри здания.
    if (collidesWithBuildings(x, y, UNIT_RADIUS, buildings)) continue;

    // Не создаём юнита поверх другого юнита.
    const overlapsUnit = units.some((unit) => {
      const ux = unit.position.x - x;
      const uy = unit.position.y - y;

      return Math.hypot(ux, uy) < UNIT_RADIUS * 2 + 2;
    });

    if (overlapsUnit) continue;

    return { x, y };
  }

  return null;
};

const getDirection = (dx, dy) => {
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const normalized = (angle + 360) % 360;

  const directions = ["e", "se", "s", "sw", "w", "nw", "n", "ne"];

  return directions[Math.round(normalized / 45) % 8];
};

const UNIT_VISION = 5;
const GATHERER_VISION = 4;
const BUILDING_VISION = 6;

const getObjectGroupId = (object) => object.group;

const isGatherer = (unit) => Boolean(unit.gatherer);

const addVision = (visible, position, radiusCells, mapSize) => {
  if (!position) return;

  const centerX = Math.round(position.x / GRID_STEP);
  const centerY = Math.round(position.y / GRID_STEP);
  const radiusSquared = radiusCells * radiusCells;
  const halfMap = mapSize / 2;

  for (let dy = -radiusCells; dy <= radiusCells; dy++) {
    for (let dx = -radiusCells; dx <= radiusCells; dx++) {
      if (dx * dx + dy * dy > radiusSquared) continue;

      const cellX = centerX + dx;
      const cellY = centerY + dy;

      const worldX = cellX * GRID_STEP;
      const worldY = cellY * GRID_STEP;

      // Не добавляем клетки, которые полностью лежат за пределами карты.
      if (
        worldX + GRID_STEP / 2 <= -halfMap ||
        worldX - GRID_STEP / 2 >= halfMap ||
        worldY + GRID_STEP / 2 <= -halfMap ||
        worldY - GRID_STEP / 2 >= halfMap
      ) {
        continue;
      }

      visible[`${cellX}:${cellY}`] = true;
    }
  }
};

const calculateFog = (state) => {
  const mapSize = getMapSize();
  const fog = {};

  for (const group of state.groups) {
    const groupId = String(group.id);
    const visible = {};

    // Рассчитываем текущую видимость от всех своих юнитов.
    for (const unit of state.units) {
      if (String(getObjectGroupId(unit)) !== groupId) continue;

      addVision(
        visible,
        unit.position,
        isGatherer(unit) ? GATHERER_VISION : UNIT_VISION,
        mapSize,
      );
    }

    // Собственные здания тоже дают обзор.
    for (const building of state.buildings) {
      if (String(getObjectGroupId(building)) !== groupId) continue;

      addVision(visible, building.position, BUILDING_VISION, mapSize);
    }

    const previousFog = state.fog?.[groupId] ?? {};

    const discoveredBuildings = {
      ...(previousFog.discoveredBuildings ?? {}),
    };

    const discoveredResources = {
      ...(previousFog.discoveredResources ?? {}),
    };
    const discoveredMarkets = { ...(previousFog.discoveredMarkets ?? {}) };

    // Проверяем, какие ранее обнаруженные здания снова попали в обзор.
    // Если здания больше нет, удаляем его из памяти.
    for (const [id, remembered] of Object.entries(discoveredBuildings)) {
      if (!isPositionVisible(visible, remembered.position)) continue;

      const current = state.buildings.find(
        (building) => String(building.id) === id,
      );

      if (!current) {
        delete discoveredBuildings[id];
      } else {
        discoveredBuildings[id] = {
          ...current,
          position: { ...current.position },
          stock: current.stock ? { ...current.stock } : undefined,
        };
      }
    }

    // То же самое для ресурсов.
    for (const [id, remembered] of Object.entries(discoveredResources)) {
      if (!isPositionVisible(visible, remembered.position)) continue;

      const current = state.resources.find(
        (resource) => String(resource.id) === id,
      );

      if (!current) {
        delete discoveredResources[id];
      } else {
        discoveredResources[id] = {
          ...current,
          position: { ...current.position },
        };
      }
    }

    for (const [id, remembered] of Object.entries(discoveredMarkets)) {
      if (!isPositionVisible(visible, remembered.position)) continue;

      const current = state.markets.find((item) => String(item.id) === id);
      if (!current) delete discoveredMarkets[id];
      else discoveredMarkets[id] = { ...current, position: { ...current.position } };
    }

    // Запоминаем здания, которые сейчас видны.
    for (const building of state.buildings) {
      if (!isPositionVisible(visible, building.position)) continue;

      discoveredBuildings[String(building.id)] = {
        ...building,
        position: { ...building.position },
        stock: building.stock ? { ...building.stock } : undefined,
      };
    }

    // Запоминаем обнаруженные ресурсы.
    for (const resource of state.resources) {
      if (!isPositionVisible(visible, resource.position)) continue;

      discoveredResources[String(resource.id)] = {
        ...resource,
        position: { ...resource.position },
      };
    }

    for (const item of state.markets) {
      if (!isPositionVisible(visible, item.position)) continue;

      discoveredMarkets[String(item.id)] = {
        ...item,
        position: { ...item.position },
      };
    }

    const previousExplored = previousFog.explored ?? {};

    fog[groupId] = {
      visible,
      explored: {
        ...previousExplored,
        ...visible,
      },
      discoveredBuildings,
      discoveredResources,
      discoveredMarkets,
    };
  }

  return fog;
};

const isPositionVisible = (visible, position) => {
  if (!position) return false;

  const x = Math.round(position.x / GRID_STEP);
  const y = Math.round(position.y / GRID_STEP);

  return Boolean(visible?.[`${x}:${y}`]);
};

export default {
  namespaced: true,

  state: () => ({
    units: [
      ...[
        [-2, 3],
        [4, 1],
        [6, -4],
      ].map(([x, y]) => unit(x, y, "group1")),
      ...[
        [-8, -6],
        [-7, -5],
        [-9, -5],
      ].map(([x, y]) => unit(x, y, "group2")),
      ...[
        [8, 6],
        [9, 5],
        [7, 7],
        [8, 7],
      ].map(([x, y]) => unit(x, y, "group3")),
    ],
    buildings: [],
    markets: [],
    // Объекты с ресурсами: лес, камень, руда, золото
    resources: [],
    // Фракции текущего сценария: id, подпись, цвет и стартовые ресурсы.
    // До загрузки сценария это стандартный набор из конфигурации
    groups: GROUP_LIST.map((group) => ({ ...group, resources: {} })),
    relations: defaultRelations(GROUP_LIST),
    // Фракции, у которых на старте были объекты: по ним считается победа
    activeGroups: [],
    fog: {},
  }),

  getters: {
    getUnitById: (state) => (id) => state.units.find((u) => u.id === id),
    getBuildings: (state) => state.buildings,
    getResources: (state) => state.resources,
    getMarkets: (state) => state.markets,
    getMarketById: (state) => (id) =>
      state.markets.find((item) => item.id === id) ?? null,
    // Фракции сценария: ими пользуются панели и цвета юнитов
    getGroups: (state) => state.groups,
    getRelations: (state) => state.relations,
    getRelation: (state) => (firstId, secondId) =>
      firstId === secondId
        ? "ally"
        : state.relations?.[firstId]?.[secondId] ?? "enemy",
    getNationStrength: (state) => (groupId) =>
      state.units.reduce(
        (total, unit) =>
          unit.group === groupId && unit.hp > 0 ? total + unit.strength : total,
        0,
      ),
    groupInfo: (state) => (id) =>
      state.groups.find((group) => group.id === id) || GROUP_LIST[0],
    getResourceById: (state) => (id) =>
      state.resources.find((item) => item.id === id) || null,
    getTerrainAt:
      () =>
        ({ x, y }) =>
          getTerrainAt(x, y),

    getStats: (state) => (unitIds) => {
      const units = state.units.filter((u) => unitIds.includes(u.id));
      if (units.length === 0) return [];
      return units.map((u) => [
        { label: "Нация", value: groupLabelOf(state.groups, u.group) },
        { label: "Тип", value: u.label },
        { label: "Здоровье", value: `${u.hp} / ${u.maxHp}` },
        { label: "Сила", value: u.strength },
        { label: "Скорость", value: u.speed },
        { label: "Скор. атаки", value: `${u.attackSpeed}/с` },
        // Характеристики добытчика есть только у рабочих
        ...(u.gatherer
          ? [
            { label: "Добыча", value: `${u.gatherRate}/с` },
            {
              label: "Груз",
              value: `${u.carryAmount} / ${u.carryCapacity}`,
            },
            { label: "Задание", value: gatherTaskLabel(state, u) },
          ]
          : []),
      ]);
    },

    // Сводка по выделенному отряду
    getSquadStats: (state) => (unitIds) => {
      const units = state.units.filter((u) => unitIds.includes(u.id));
      if (units.length === 0) return null;

      // Группировка юнитов по ключу: тип или группа
      const groupUnits = (keyOf, labelOf) => {
        const buckets = new Map();

        units.forEach((u) => {
          const key = keyOf(u);
          const bucket = buckets.get(key) ?? {
            key,
            label: labelOf(u),
            count: 0,
          };

          bucket.count += 1;
          buckets.set(key, bucket);
        });

        return [...buckets.values()].sort((a, b) => b.count - a.count);
      };

      const average = (getValue) =>
        Math.round(
          units.reduce((sum, u) => sum + getValue(u), 0) / units.length,
        );

      // Отряд целиком из добытчиков: для него показываем сводку по добыче
      const gathererOnly = units.every((u) => u.gatherer);

      return {
        count: units.length,
        types: groupUnits(
          (u) => u.type,
          (u) => u.label,
        ),
        groups: groupUnits(
          (u) => u.group,
          (u) => groupLabelOf(state.groups, u.group),
        ),
        totalHp: units.reduce((sum, u) => sum + u.hp, 0),
        totalMaxHp: units.reduce((sum, u) => sum + u.maxHp, 0),
        totalStrength: units.reduce((sum, u) => sum + u.strength, 0),
        speed: average((u) => u.speed),
        attackSpeed: Math.round(average((u) => u.attackSpeed * 10)) / 10,
        gathererOnly,
        gatherRate: gathererOnly
          ? Math.round(average((u) => u.gatherRate) * 10) / 10
          : 0,
        carryCapacity: gathererOnly ? average((u) => u.carryCapacity) : 0,
        // Сколько ресурсов рабочие держат в руках и сколько уже занято работой
        carryAmount: gathererOnly
          ? units.reduce((sum, u) => sum + (u.carryAmount ?? 0), 0)
          : 0,
        working: gathererOnly ? units.filter((u) => u.gatherTarget).length : 0,
      };
    },

    getBuildingStats: (state) => (buildingId) => {
      const b = state.buildings.find((x) => x.id === buildingId);
      if (!b) return null;

      const rows = [
        { label: "Нация", value: groupLabelOf(state.groups, b.group) },
        { label: "Здоровье", value: `${b.hp} / ${b.maxHp}` },
      ];

      // У склада показываем вместимость и что в нём уже лежит
      if (b.storage) {
        rows.push({
          label: "Вместимость",
          value: `${storedTotal(b)} / ${b.capacity}`,
        });

        RESOURCE_KINDS.forEach((kind) => {
          const amount = b.stock?.[kind.id] ?? 0;
          if (amount > 0) rows.push({ label: kind.label, value: amount });
        });
      }

      return rows;
    },

    // Характеристики объекта с ресурсами: что это и сколько осталось добыть
    getResourceStats: (state) => (resourceId) => {
      const r = state.resources.find((item) => item.id === resourceId);
      if (!r) return null;

      // Сколько рабочих уже занято этим объектом
      const workers = state.units.filter(
        (u) => u.gatherTarget?.id === r.id,
      ).length;

      return [
        { label: "Объект", value: r.label },
        { label: "Ресурс", value: resourceKindById(r.yields).label },
        { label: "Остаток", value: `${r.amount} / ${r.maxAmount}` },
        ...(workers > 0 ? [{ label: "Рабочих", value: workers }] : []),
      ];
    },

    // Занятие рабочего: добывает объект или несёт груз на склад
    getGatherTask: (state) => (unitId) => {
      const unit = state.units.find((item) => item.id === unitId);

      return unit ? gatherTaskLabel(state, unit) : "Нет";
    },

    canPlace: (state) => (world, type) => {
      const c = snapToGrid(world, type);

      const { width, height } = getBuildingDimensions(type);
      const halfWidth = width / 2;
      const halfHeight = height / 2;

      const box = {
        left: c.x - halfWidth,
        right: c.x + halfWidth,
        top: c.y - halfHeight,
        bottom: c.y + halfHeight,
      };

      const limit = getMapSize() / 2;

      // Проверка границ карты
      if (
        box.left < -limit ||
        box.right > limit ||
        box.top < -limit ||
        box.bottom > limit
      ) {
        return false;
      }

      // Проверка всей площади постройки
      const step = 8;
      const stepsX = Math.max(1, Math.ceil(width / step));
      const stepsY = Math.max(1, Math.ceil(height / step));

      for (let i = 0; i <= stepsX; i++) {
        for (let j = 0; j <= stepsY; j++) {
          const x = box.left + (width * i) / stepsX;
          const y = box.top + (height * j) / stepsY;

          const terrain = getTerrainAt(x, y);

          if (terrain !== type.terrain) {
            return false;
          }
        }
      }

      // Проверка столкновений с постройками и объектами ресурсов
      return !collectObstacles(state).some((b) => {
        const a = aabb(b);

        return (
          box.left < a.right &&
          box.right > a.left &&
          box.top < a.bottom &&
          box.bottom > a.top
        );
      });
    },

    getGhost:
      (state, getters, rootState) =>
        (world, type, group = rootState.game.buildGroup) => {
          if (!world || !type) return null;

          const c = snapToGrid(world, type);
          const { width, height } = getBuildingDimensions(type);

          const cost = buildCostOf(state, group, type);
          const stock = groupStockTotals(state.buildings, group);
          const missing = missingResources(stock, cost);
          const affordable = Object.keys(missing).length === 0;
          const placeable = getters.canPlace(world, type);

          return {
            ...c,
            width,
            height,
            // Призрак краснеет и от занятого места, и от нехватки ресурсов
            valid: placeable && affordable,
            placeable,
            affordable,
            missing,
            missingLabel: costLabel(missing),
          };
        },

    // Пул ресурсов группы: сумма запаса всех её складов
    getGroupStock: (state) => (group) =>
      groupStockTotals(state.buildings, group),

    // Вместимость складов группы: редактор проверяет, влезут ли стартовые ресурсы
    getGroupStorageInfo: (state) => (group) => {
      const storages = groupStorages(state.buildings, group);

      return {
        storages: storages.length,
        capacity: storages.reduce(
          (sum, storage) => sum + (storage.capacity ?? 0),
          0,
        ),
      };
    },

    // Сколько ресурсов не хватает группе на цену: {} - хватает
    getMissingFor: (state) => (group, cost) =>
      missingResources(groupStockTotals(state.buildings, group), cost),

    // Цена постройки для группы: склад бесплатен, если складов не осталось
    getBuildCost: (state) => (group, type) => {
      const definition = buildingType(type);
      if (!definition) return {};

      return buildCostOf(state, group, definition);
    },

    // Что можно заказать в казарме: тип юнита, цена и доступность
    getSpawnOptions: (state) => (buildingId) => {
      const building = state.buildings.find((item) => item.id === buildingId);

      // Юнитов производят только казармы
      if (!building || building.type !== "barrack") return [];

      const stock = groupStockTotals(state.buildings, building.group);

      return Object.values(UNIT_TYPES).map((definition) => {
        const missing = missingResources(stock, definition.cost);

        return {
          id: definition.type,
          label: definition.label,
          cost: definition.cost ?? {},
          costLabel: costLabel(definition.cost),
          missing,
          missingLabel: costLabel(missing),
          affordable: Object.keys(missing).length === 0,
        };
      });
    },

    getUnitIdsByRect: (state) => (rect) => {
      if (!rect) return [];
      return state.units
        .filter((u) => {
          const sp = u.screen;
          return (
            sp.x >= rect.x1 &&
            sp.x <= rect.x2 &&
            sp.y >= rect.y1 &&
            sp.y <= rect.y2
          );
        })
        .map((u) => u.id);
    },

    getMoveSlots:
      (state) =>
        ({ unitIds, target }) => {
          if (unitIds.length === 0) return [];
          const sorted = [...unitIds].sort((a, b) => {
            const ua = state.units.find((u) => u.id === a);
            const ub = state.units.find((u) => u.id === b);
            const da = Math.hypot(
              ua.position.x - target.x,
              ua.position.y - target.y,
            );
            const db = Math.hypot(
              ub.position.x - target.x,
              ub.position.y - target.y,
            );
            return da - db;
          });
          const slots = computeFormationSlots(target, sorted.length);
          // Ресурсы такие же препятствия, как постройки: точки формации их обходят
          const obstacles = collectObstacles(state);

          return sorted.map((id, i) => {
            const s = resolveCollisions(
              slots[i].x,
              slots[i].y,
              UNIT_RADIUS,
              obstacles,
            );
            return { id, target: { x: clamp(s.x), y: clamp(s.y) } };
          });
        },

    getPathSegments: () => (unit) => {
      const segments = [];
      let from = unit.position;

      // Текущий путь
      if (unit.path && unit.path.length > 0) {
        for (let i = unit.pathIndex; i < unit.path.length; i++) {
          const to = unit.path[i];
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const len = Math.hypot(dx, dy);
          const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
          segments.push({
            left: `${from.x}px`,
            top: `${from.y}px`,
            width: `${len}px`,
            transform: `rotate(${angle}deg)`,
            transformOrigin: "0 50%",
          });
          from = to;
        }
      }

      // Точки из очереди
      if (unit.targetQueue && unit.targetQueue.length > 0) {
        for (const to of unit.targetQueue) {
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const len = Math.hypot(dx, dy);
          const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
          segments.push({
            left: `${from.x}px`,
            top: `${from.y}px`,
            width: `${len}px`,
            transform: `rotate(${angle}deg)`,
            transformOrigin: "0 50%",
          });
          from = to;
        }
      }

      return segments;
    },
  },

  mutations: {
    SET_ATTACK_TARGET: (state, { unitIds, targetId, targetType }) => {
      unitIds.forEach((id) => {
        const u = state.units.find((unit) => unit.id === id);
        if (!u) return;

        // Атака отменяет рейс за добычей
        stopGather(u);

        u.attackTarget = { id: targetId, type: targetType };
        u.marketTarget = null;
        u.marketSlot = null;
        u.attackTimer = 0;
        // Сторона цели будет выбрана при первом поиске пути с учётом занятых сторон
        u.attackSlot = null;
        u.repathTimer = 0;
        u.target = null;
        u.path = [];
        u.pathIndex = 0;
        u.targetQueue = [];
      });
    },

    // Задание добычи: рабочий работает на объекте с ресурсами
    SET_GATHER_TARGET: (state, { unitIds, resourceId }) => {
      const resource =
        state.resources.find((item) => item.id === resourceId) ?? null;

      unitIds.forEach((id) => {
        const u = state.units.find((unit) => unit.id === id);
        // Добывать умеют только рабочие
        if (!u || !u.gatherer) return;

        // Груз другого вида не смешиваем: перед новым заданием он сбрасывается
        if (u.carryKind && u.carryKind !== resource?.yields) {
          u.carryKind = null;
          u.carryAmount = 0;
        }

        u.gatherTarget = { id: resourceId };
        u.marketTarget = null;
        u.marketSlot = null;
        u.gatherSlot = null;
        u.gatherTimer = 0;
        u.gatherDepotId = null;
        u.gatherDepotSlot = null;
        u.forceDeliver = false;
        u.attackTarget = null;
        u.attackTimer = 0;
        u.attackSlot = null;
        u.repathTimer = 0;
        u.target = null;
        u.path = [];
        u.pathIndex = 0;
        u.targetQueue = [];
      });
    },

    // Добыча: остаток в объекте уменьшается, выработанный объект исчезает
    HARVEST_RESOURCE: (state, { id, amount }) => {
      const resource = state.resources.find((item) => item.id === id);
      if (!resource) return;

      resource.amount = Math.max(0, resource.amount - amount);

      if (resource.amount <= 0) {
        state.resources = state.resources.filter((item) => item.id !== id);
      }
    },

    // Разгрузка: запас склада пополняется видом ресурса из рук рабочего
    DEPOSIT_RESOURCE: (state, { buildingId, kind, amount }) => {
      const building = state.buildings.find((item) => item.id === buildingId);
      if (!building || !building.storage) return;

      building.stock[kind] = (building.stock[kind] ?? 0) + amount;
    },

    // Трата ресурсов: списываем со складов группы, начиная с ближайшего
    // к месту траты, при нехватке — из нескольких складов.
    // Больше, чем лежит на складах группы, списать нельзя
    SPEND_RESOURCES: (state, { group, cost, origin = null }) => {
      const storages = groupStorages(state.buildings, group);

      splitPayment(storages, cost, origin).forEach(({ id, take }) => {
        const storage = storages.find((item) => item.id === id);
        if (!storage) return;

        Object.entries(take).forEach(([kind, amount]) => {
          storage.stock[kind] = Math.max(
            0,
            (storage.stock[kind] ?? 0) - amount,
          );
        });
      });
    },

    APPLY_DAMAGE: (state, { id, amount, time, attackerGroup }) => {
      const target =
        state.units.find((u) => u.id === id) ||
        state.buildings.find((b) => b.id === id);

      if (!target) return;

      target.hp = Math.max(0, target.hp - amount);
      target.damagedAt = time;

      if (attackerGroup) target.lastAttackerGroup = attackerGroup;
    },

    REMOVE_DESTROYED: (state) => {
      const aliveUnits = state.units.filter((unit) => unit.hp > 0);
      const aliveBuildings = state.buildings.filter(
        (building) => building.hp > 0,
      );

      if (aliveUnits.length !== state.units.length) {
        state.units = aliveUnits;
      }

      if (aliveBuildings.length !== state.buildings.length) {
        state.buildings = aliveBuildings;
      }
    },

    SELF_DESTRUCT: (state, unitIds) => {
      const ids = new Set(unitIds);

      state.units.forEach((unit) => {
        if (ids.has(unit.id)) {
          unit.hp = 0;
        }
      });
    },

    SET_TARGET: (state, { id, target }) => {
      const u = state.units.find((u) => u.id === id);
      if (!u) return;
      if (!target) {
        u.marketTarget = null;
        u.marketSlot = null;
        u.target = null;
        u.path = [];
        u.pathIndex = 0;
        u.targetQueue = [];
        u.pathPending = false;
        u.moveTimer = 0;
        return;
      }
      u.attackTarget = null;
      u.attackTimer = 0;
      u.marketTarget = null;
      u.marketSlot = null;
      // Приказ идти отменяет рейс за добычей
      stopGather(u);
      let t = { x: clamp(target.x), y: clamp(target.y) };
      const obstacles = collectObstacles(state);

      // Если точка внутри здания или объекта ресурсов — выталкиваем её на границу
      if (collidesWithBuildings(t.x, t.y, UNIT_RADIUS, obstacles)) {
        const fixed = resolveCollisions(t.x, t.y, UNIT_RADIUS, obstacles);
        t = { x: clamp(fixed.x), y: clamp(fixed.y) };
      }

      u.target = t;
      u.targetQueue = [];
      u.path = [];
      u.pathIndex = 0;
      // Путь посчитается в кадре симуляции
      u.pathPending = true;
      u.moveTimer = 0;
      u.waypointIndex = -1;
    },

    ADD_TARGET_TO_QUEUE: (state, { id, target }) => {
      const u = state.units.find((u) => u.id === id);
      if (!u) return;
      // Точка маршрута тоже отменяет рейс за добычей
      stopGather(u);
      u.marketTarget = null;
      u.marketSlot = null;
      let t = { x: clamp(target.x), y: clamp(target.y) };
      const obstacles = collectObstacles(state);

      // Если точка внутри здания или объекта ресурсов — выталкиваем её на границу
      if (collidesWithBuildings(t.x, t.y, UNIT_RADIUS, obstacles)) {
        const fixed = resolveCollisions(t.x, t.y, UNIT_RADIUS, obstacles);
        t = { x: clamp(fixed.x), y: clamp(fixed.y) };
      }

      u.targetQueue.push(t);

      // Путь к первой точке маршрута считается в кадре симуляции
      if (!u.target || u.pathIndex >= u.path.length) {
        u.target = u.targetQueue.shift();
        u.path = [];
        u.pathIndex = 0;
        u.pathPending = true;
        u.moveTimer = 0;
        u.waypointIndex = -1;
      }
    },

    SET_POSITION: (state, { id, x, y }) => {
      const u = state.units.find((u) => u.id === id);
      if (!u) return;

      const nextX = clamp(x);
      const nextY = clamp(y);

      const dx = nextX - u.position.x;
      const dy = nextY - u.position.y;

      // Если юнит действительно переместился, обновляем направление.
      // При остановке сохраняем последнее направление.
      if (Math.hypot(dx, dy) > 0.001) {
        u.direction = getDirection(dx, dy);
      }

      u.position.x = nextX;
      u.position.y = nextY;
    },

    SET_SCREEN: (state, { id, screen }) => {
      const u = state.units.find((u) => u.id === id);
      if (u) u.screen = screen;
    },

    SET_BUILDING_SCREEN: (state, { id, screen }) => {
      const b = state.buildings.find((b) => b.id === id);
      if (b) b.screen = screen;
    },

    ADD_BUILDING: (
      state,
      { type, size, width, height, position, group = "group1" },
    ) => {
      const definition = buildingType(type);
      if (!definition) return;

      const building = {
        id: "b" + nextBuildingId++,
        type,
        position,
        group,
        size: size ? size * GRID_STEP : undefined,
        width: width ? width * GRID_STEP : undefined,
        height: height ? height * GRID_STEP : undefined,
        hp: definition.hp,
        maxHp: definition.hp,
        damagedAt: null,
        screen: { x: 0, y: 0 },
      };

      // Склад: сюда рабочие носят добычу, запас ведём отдельно по видам ресурсов
      if (definition.storage) {
        building.storage = true;
        building.capacity = definition.capacity ?? 0;
        building.stock = emptyStock();
      }

      state.buildings.push(building);
    },

    ADD_RESOURCE: (state, { type, x, y }) => {
      const definition = resourceTypeById(type);
      if (!definition) return;

      state.resources.push(resource(x, y, definition));
    },

    ADD_MARKET: (state, { x, y }) => {
      state.markets.push(market(x, y));
    },

    ADD_UNIT: (
      state,
      {
        position,
        group,
        movementType = MOVEMENT_TYPES.LAND,
        unitType = UNIT_TYPES.SWORDSMAN,
      },
    ) => {
      const newUnit = unit(0, 0, group, movementType, unitType);
      newUnit.position = position;
      state.units.push(newUnit);
    },

    // Фракции сценария: редактор задаёт список целиком
    SET_GROUPS: (state, groups) => {
      state.groups = groups;
    },

    SET_RELATIONS: (state, relations) => {
      state.relations = relations;
    },

    SET_RELATION: (state, { firstId, secondId, relation }) => {
      state.relations = {
        ...state.relations,
        [firstId]: { ...state.relations[firstId], [secondId]: relation },
        [secondId]: { ...state.relations[secondId], [firstId]: relation },
      };

      if (relation !== "ally") return;

      state.units.forEach((unit) => {
        const target = unit.attackTarget
          ? unit.attackTarget.type === "unit"
            ? state.units.find((item) => item.id === unit.attackTarget.id)
            : state.buildings.find((item) => item.id === unit.attackTarget.id)
          : null;
        const pairMatches =
          target &&
          ((unit.group === firstId && target.group === secondId) ||
            (unit.group === secondId && target.group === firstId));

        if (!pairMatches) return;

        unit.attackTarget = null;
        unit.attackTimer = 0;
        unit.attackSlot = null;
        unit.repathTimer = 0;
        unit.target = null;
        unit.path = [];
        unit.pathIndex = 0;
        unit.targetQueue = [];
      });
    },

    // Фракции, которые реально есть на карте: по ним считается победа
    SET_ACTIVE_GROUPS: (state, groups) => {
      state.activeGroups = groups;
    },

    // Стартовые ресурсы группы: раскладываются по её складам.
    // Излишек, который не влез в склады, отбрасывается
    CREDIT_GROUP_RESOURCES: (state, { group, amounts }) => {
      const storages = groupStorages(state.buildings, group);

      if (storages.length === 0) return;

      distributeToStorages(storages, amounts);
    },

    REMOVE_UNIT: (state, id) => {
      state.units = state.units.filter((unit) => unit.id !== id);
    },

    REMOVE_BUILDING: (state, id) => {
      state.buildings = state.buildings.filter((item) => item.id !== id);
    },

    REMOVE_RESOURCE: (state, id) => {
      state.resources = state.resources.filter((item) => item.id !== id);
    },

    REMOVE_MARKET: (state, id) => {
      state.markets = state.markets.filter((item) => item.id !== id);
      state.units.forEach((unit) => {
        if (unit.marketTarget?.id !== id) return;
        unit.marketTarget = null;
        unit.marketSlot = null;
        unit.target = null;
        unit.path = [];
        unit.pathIndex = 0;
        unit.pathPending = false;
      });
    },

    SET_MARKET_TARGET: (state, { unitIds, marketId }) => {
      unitIds.forEach((id) => {
        const unit = state.units.find((item) => item.id === id);
        if (!unit) return;

        stopGather(unit);
        unit.attackTarget = null;
        unit.attackTimer = 0;
        unit.attackSlot = null;
        unit.marketTarget = { id: marketId };
        unit.marketSlot = null;
        unit.target = null;
        unit.path = [];
        unit.pathIndex = 0;
        unit.pathPending = false;
        unit.targetQueue = [];
        unit.repathTimer = 0;
      });
    },

    CLEAR_MARKET_TARGETS: (state, marketId) => {
      state.units.forEach((unit) => {
        if (unit.marketTarget?.id !== marketId) return;

        unit.marketTarget = null;
        unit.marketSlot = null;
        unit.target = null;
        unit.path = [];
        unit.pathIndex = 0;
        unit.pathPending = false;
        unit.targetQueue = [];
      });
    },

    CLEAR_MAP: (state) => {
      state.units = [];
      state.buildings = [];
      state.resources = [];
      state.markets = [];
      state.fog = {};
    },

    SET_FOG(state, fog) {
      state.fog = fog;
    },

    SET_NEXT_IDS(state, { nextUnitId: nui, nextBuildingId: nbi, nextResourceId: nri, nextMarketId: nmi }) {
      nextUnitId = nui;
      nextBuildingId = nbi;
      nextResourceId = nri;
      nextMarketId = nmi;
    },

    // Прямая загрузка юнита с готовыми координатами
    LOAD_UNIT: (state, unitData) => {
      state.units.push(unitData);
    },

    // Прямая загрузка здания с готовыми координатами
    LOAD_BUILDING: (state, buildingData) => {
      state.buildings.push(buildingData);
    },

    // Прямая загрузка ресурса с готовыми координатами
    LOAD_RESOURCE: (state, resourceData) => {
      state.resources.push(resourceData);
    },

    // Прямая загрузка рынка с готовыми координатами
    LOAD_MARKET: (state, marketData) => {
      state.markets.push(marketData);
    },
  },

  actions: {
    // Обёртка для разгрузки ресурса с записью статистики
    depositResource: ({ state, commit }, { buildingId, kind, amount }) => {
      const building = state.buildings.find((item) => item.id === buildingId);
      if (!building || !building.storage) return;

      commit('DEPOSIT_RESOURCE', { buildingId, kind, amount });

      commit(
        'stats/RESOURCE_COLLECTED',
        { groupId: building.group, kind, amount },
        { root: true },
      );
    },

    // Обёртка для удаления уничтоженных с записью статистики потерь
    removeDestroyed: ({ state, commit, dispatch }) => {
      const destroyedUnits = state.units.filter((unit) => unit.hp <= 0);
      const destroyedBuildings = state.buildings.filter(
        (building) => building.hp <= 0,
      );

      destroyedUnits.forEach((unit) => {
        dispatch(
          'stats/recordUnitDestroyed',
          {
            attackerGroupId: unit.lastAttackerGroup ?? null,
            victimGroupId: unit.group,
          },
          { root: true },
        );
      });

      destroyedBuildings.forEach((building) => {
        dispatch(
          'stats/recordBuildingDestroyed',
          {
            attackerGroupId: building.lastAttackerGroup ?? null,
            victimGroupId: building.group,
          },
          { root: true },
        );
      });

      commit('REMOVE_DESTROYED');
    },

    projectToScreen: ({ state, rootState, commit }) => {
      const { viewport, camera } = rootState.game;
      state.units.forEach((u) => {
        commit("SET_SCREEN", {
          id: u.id,
          screen: worldToScreen(u.position, viewport, camera),
        });
      });
      state.buildings.forEach((b) => {
        commit("SET_BUILDING_SCREEN", {
          id: b.id,
          screen: worldToScreen(b.position, viewport, camera),
        });
      });
    },

    updateFog: ({ state, commit }) => {
      commit("SET_FOG", calculateFog(state));
    },

    loadScenario: ({ state, commit, dispatch }, rawScenario) => {
      if (!rawScenario) return;

      // Сценарии редактора и встроенные приводятся к одному виду
      const scenario = normalizeScenario(rawScenario);

      commit(
        "game/SET_GAME_RESULT",
        {
          isGameOver: false,
          winnerGroup: null,
          isDraw: false,
        },
        { root: true },
      );

      commit("game/SET_VICTORY_CONDITION", scenario.victoryCondition, {
        root: true,
      });

      // Размер карты и местность задаются до создания объектов
      setMapTiles(scenario.tiles);
      fillTerrain(scenario.terrain);

      commit("CLEAR_MAP");
      commit("SET_GROUPS", scenario.groups);
      commit("SET_RELATIONS", scenario.relations);

      // ✅ Инициализация статистики ПОСЛЕ установки групп
      dispatch('stats/initStats', null, { root: true });

      // Создаём юнитов с новыми ID.
      scenario.units.forEach(({ x, y, group, movementType, type }) => {
        const selectedUnitType = type ? unitTypeByType(type) : null;

        commit("ADD_UNIT", {
          position: { x: x * GRID_STEP, y: y * GRID_STEP },
          group,
          movementType: movementType ?? MOVEMENT_TYPES.LAND,
          unitType: selectedUnitType ?? UNIT_TYPES.SWORDSMAN,
        });
      });

      // Создаём здания с новыми ID.
      scenario.buildings.forEach(({ type, x, y, group, orientation }) => {
        const definition = buildingType(type);
        if (!definition) return;
        const orientedDefinition =
          type === "ship" && orientation === "horizontal"
            ? {
              ...definition,
              width: definition.height,
              height: definition.width,
            }
            : definition;
        const position = snapToGrid(
          {
            x: x * GRID_STEP,
            y: y * GRID_STEP,
          },
          orientedDefinition,
        );

        commit("ADD_BUILDING", {
          type,
          size: definition.size,
          width: orientedDefinition.width,
          height: orientedDefinition.height,
          group,
          position,
        });
      });

      // Создаём объекты с ресурсами: лес, камень, руда и золото.
      scenario.resources.forEach(({ type, x, y }) => {
        commit("ADD_RESOURCE", { type, x, y });
      });

      scenario.markets.forEach(({ x, y }) => {
        commit("ADD_MARKET", { x, y });
      });

      // Стартовые ресурсы фракций лежат в их складах
      scenario.groups.forEach((group) => {
        commit("CREDIT_GROUP_RESOURCES", {
          group: group.id,
          amounts: group.resources,
        });
      });

      // Победа считается только по фракциям, которые есть на карте
      commit("SET_ACTIVE_GROUPS", [
        ...new Set([
          ...state.units.map((item) => item.group),
          ...state.buildings.map((item) => item.group),
        ]),
      ]);
      dispatch("updateFog");
      dispatch("checkGameResult");
    },

    exchangeAtMarket: (
      { state, rootState, getters, commit },
      { marketId, groupId, fromKind, toKind, amount },
    ) => {
      const marketExists = state.markets.some((item) => item.id === marketId);
      const allowedAmounts = [10, 50, 100];
      const value = Number(amount);
      const validKind = (kind) => RESOURCE_KINDS.some((item) => item.id === kind);

      if (
        !marketExists ||
        rootState.game.activeMarketId !== marketId ||
        rootState.game.activeMarketGroupId !== groupId ||
        !allowedAmounts.includes(value) ||
        !validKind(fromKind) ||
        !validKind(toKind) ||
        fromKind === toKind
      ) {
        return { error: "Параметры обмена неверны." };
      }

      if (groupStorages(state.buildings, groupId).length === 0) {
        return { error: "У этой нации нет склада для хранения ресурсов." };
      }

      const stock = getters.getGroupStock(groupId);
      if ((stock[fromKind] ?? 0) < value) {
        return { error: "Недостаточно ресурсов для обмена." };
      }

      const received = Math.floor(value * 0.9);

      commit("SPEND_RESOURCES", {
        group: groupId,
        cost: { [fromKind]: value },
        origin: state.markets.find((item) => item.id === marketId).position,
      });
      commit("CREDIT_GROUP_RESOURCES", {
        group: groupId,
        amounts: { [toKind]: received },
      });

      return { received };
    },

    proposeAlliance: ({ state, rootState, commit }, { from, to }) => {
      if (from === to || rootState.game.buildGroup !== from) return null;
      if (!state.groups.some((group) => group.id === from)) return null;
      if (!state.groups.some((group) => group.id === to)) return null;
      if (state.relations?.[from]?.[to] === "ally") return null;

      const powerOf = (groupId) =>
        state.units.reduce(
          (total, unit) =>
            unit.group === groupId && unit.hp > 0
              ? total + unit.strength
              : total,
          0,
        );

      const senderPower = powerOf(from);
      const receiverPower = powerOf(to);

      if (receiverPower < senderPower) {
        commit("SET_RELATION", {
          firstId: from,
          secondId: to,
          relation: "ally",
        });
        commit(
          "game/ADD_ALLIANCE_NOTIFICATION",
          { strongerId: from, weakerId: to },
          { root: true },
        );
        commit(
          "game/REMOVE_ALLIANCE_PROPOSALS_BETWEEN",
          { firstId: from, secondId: to },
          { root: true },
        );

        return { automatic: true };
      }

      commit(
        "game/ADD_ALLIANCE_PROPOSAL",
        { from, to },
        { root: true },
      );

      return { pending: true };
    },

    respondToAlliance: ({ rootState, commit }, { from, to, accept }) => {
      const hasProposal = rootState.game.pendingAllianceProposals.some(
        (proposal) => proposal.from === from && proposal.to === to,
      );

      if (rootState.game.buildGroup !== to || !hasProposal) return false;

      const strengthOf = (groupId) =>
        rootState.map.units.reduce(
          (total, unit) =>
            unit.group === groupId && unit.hp > 0
              ? total + unit.strength
              : total,
          0,
        );
      const senderPower = strengthOf(from);
      const receiverPower = strengthOf(to);
      const mustAccept = receiverPower < senderPower;

      if (accept || mustAccept) {
        commit("SET_RELATION", {
          firstId: from,
          secondId: to,
          relation: "ally",
        });

        if (senderPower > receiverPower) {
          commit(
            "game/ADD_ALLIANCE_NOTIFICATION",
            { strongerId: from, weakerId: to },
            { root: true },
          );
        } else if (receiverPower > senderPower) {
          commit(
            "game/ADD_ALLIANCE_NOTIFICATION",
            { strongerId: to, weakerId: from },
            { root: true },
          );
        }
      }

      commit(
        "game/REMOVE_ALLIANCE_PROPOSAL",
        { from, to },
        { root: true },
      );

      return Boolean(accept || mustAccept);
    },

    declareRivalry: ({ state, rootState, commit }, { from, to }) => {
      if (from === to || rootState.game.buildGroup !== from) return false;

      const getPower = (groupId) =>
        state.units.reduce(
          (total, unit) =>
            unit.group === groupId && unit.hp > 0
              ? total + unit.strength
              : total,
          0,
        );

      if (getPower(from) < getPower(to)) return false;

      commit("SET_RELATION", {
        firstId: from,
        secondId: to,
        relation: "enemy",
      });
      commit(
        "game/REMOVE_ALLIANCE_PROPOSALS_BETWEEN",
        { firstId: from, secondId: to },
        { root: true },
      );
      commit(
        "game/REMOVE_ALLIANCE_NOTIFICATIONS_BETWEEN",
        { firstId: from, secondId: to },
        { root: true },
      );

      return true;
    },

    moveUnits: ({ state, commit, rootState, dispatch }, dt) => {
      if (rootState.game.isGameOver) return;
      const R = UNIT_RADIUS;
      const B = collectObstacles(state);
      let pathBudget = PATH_REQUESTS_PER_FRAME;

      const getAttackTarget = (u) => {
        if (!u.attackTarget) return null;

        if (u.attackTarget.type === "unit") {
          return state.units.find((target) => target.id === u.attackTarget.id);
        }

        return state.buildings.find(
          (target) => target.id === u.attackTarget.id,
        );
      };

      state.units.forEach((u) => {
        u.repathTimer = Math.max(0, (u.repathTimer || 0) - dt);

        if (u.pathPending) {
          if (pathBudget <= 0) return;

          pathBudget -= 1;
          u.pathPending = false;
          u.path = u.target
            ? buildPath(u.position, u.target, B, UNIT_RADIUS, u.movementType)
            : [];
          u.pathIndex = 0;
          u.moveTimer = 0;
          u.waypointIndex = -1;

          if (u.path.length === 0) {
            u.target = null;
            u.targetQueue = [];
            return;
          }
        }

        if (u.marketTarget) {
          const targetMarket = state.markets.find(
            (item) => item.id === u.marketTarget.id,
          );

          if (!targetMarket) {
            commit("CLEAR_MARKET_TARGETS", u.marketTarget.id);
            return;
          }

          if (
            distanceToObject(u.position, targetMarket, "market") <=
            GATHER_RANGE
          ) {
            const marketId = targetMarket.id;
            const groupId = u.group;

            commit("CLEAR_MARKET_TARGETS", marketId);
            commit(
              "game/OPEN_MARKET",
              { marketId, groupId },
              { root: true },
            );
            return;
          }

          if ((!u.target || !u.path || u.path.length === 0) && u.repathTimer <= 0) {
            const visitors = state.units.filter(
              (other) =>
                other.id !== u.id &&
                other.marketTarget?.id === targetMarket.id &&
                other.marketSlot !== null,
            );
            const { path, slot } = buildAttackPath(
              u.position,
              targetMarket,
              B,
              u.movementType,
              "market",
              {
                slots: Math.max(ATTACK_SLOTS, visitors.length + 1),
                occupied: visitors.map((other) => other.marketSlot),
              },
            );

            u.path = path;
            u.pathIndex = 0;
            u.marketSlot = slot;
            u.target = path.length > 0 ? path[path.length - 1] : null;
            u.repathTimer = path.length > 0 ? 0 : REPATH_DELAY;
          }
        }

        if (u.gatherer && (u.gatherTarget || u.forceDeliver)) {
          const { resource, deliver } = gatherPhaseOf(state, u);

          if (deliver) {
            if (u.carryAmount <= 0) {
              clearGather(u);
              return;
            }

            const depot = findGatherDepot(state, u);

            if (!depot) {
              u.path = [];
              u.pathIndex = 0;
              u.target = null;
              u.gatherDepotId = null;
              u.gatherDepotSlot = null;
              u.moveTimer = 0;
              u.waypointIndex = -1;
              return;
            }

            if (u.gatherDepotId !== depot.id) {
              u.gatherDepotId = depot.id;
              u.gatherDepotSlot = null;
              u.repathTimer = 0;
              u.path = [];
              u.pathIndex = 0;
              u.target = null;
            }

            if (
              distanceToObject(u.position, depot, "building") <= GATHER_RANGE
            ) {
              const free = (depot.capacity ?? 0) - storedTotal(depot);
              const accepted = Math.max(0, Math.min(u.carryAmount, free));

              if (accepted > 0) {
                dispatch("depositResource", {
                  buildingId: depot.id,
                  kind: u.carryKind,
                  amount: accepted,
                });

                u.carryAmount -= accepted;
              }

              u.path = [];
              u.pathIndex = 0;
              u.target = null;
              u.moveTimer = 0;
              u.waypointIndex = -1;

              if (u.carryAmount <= 0) {
                u.carryKind = null;
                u.forceDeliver = false;
                u.gatherDepotId = null;
                u.gatherDepotSlot = null;
                u.gatherTimer = 0;

                if (!resource || resource.amount <= 0) clearGather(u);
              } else {
                u.gatherDepotId = null;
                u.gatherDepotSlot = null;
                u.repathTimer = 0;
              }

              return;
            }

            if (!u.target || !u.path || u.path.length === 0) {
              plotGatherPath(u, depot, "building", B, state);
            }
          } else if (
            distanceToObject(u.position, resource, "resource") <= GATHER_RANGE
          ) {
            u.path = [];
            u.pathIndex = 0;
            u.target = null;

            const interval = 1 / Math.max(0.1, u.gatherRate || 1);
            u.gatherTimer += dt;

            while (
              u.gatherTimer >= interval &&
              resource.amount > 0 &&
              u.carryAmount < u.carryCapacity
            ) {
              const take = Math.min(
                1,
                resource.amount,
                u.carryCapacity - u.carryAmount,
              );

              commit("HARVEST_RESOURCE", { id: resource.id, amount: take });

              u.carryAmount += take;
              u.carryKind = resource.yields;
              u.gatherTimer -= interval;
            }

            if (u.carryAmount >= u.carryCapacity) u.gatherTimer = 0;

            return;
          } else if (!u.target || !u.path || u.path.length === 0) {
            plotGatherPath(u, resource, "resource", B, state);
          }
        }

        if (u.attackTarget) {
          const target = getAttackTarget(u);

          if (
            target &&
            state.relations?.[u.group]?.[target.group] !== "enemy"
          ) {
            u.attackTarget = null;
            u.attackTimer = 0;
            u.attackSlot = null;
            u.repathTimer = 0;
            u.target = null;
            u.path = [];
            u.pathIndex = 0;
            u.targetQueue = [];
            return;
          }

          if (!target || target.hp <= 0) {
            u.attackTarget = null;
            u.attackTimer = 0;
            u.attackSlot = null;
            u.repathTimer = 0;
            u.target = null;
            u.path = [];
            u.pathIndex = 0;
            u.targetQueue = [];
            return;
          }

          const targetWidth =
            u.attackTarget.type === "unit"
              ? UNIT_RADIUS * 2
              : (target.width ?? target.size);

          const targetHeight =
            u.attackTarget.type === "unit"
              ? UNIT_RADIUS * 2
              : (target.height ?? target.size);

          const dx = Math.max(
            Math.abs(u.position.x - target.position.x) - targetWidth / 2,
            0,
          );

          const dy = Math.max(
            Math.abs(u.position.y - target.position.y) - targetHeight / 2,
            0,
          );

          const distance = Math.hypot(dx, dy);
          const unitAttackRange = u.attackRange ?? ATTACK_RANGE;

          if (distance <= unitAttackRange) {
            u.target = null;
            u.path = [];
            u.pathIndex = 0;
            u.attackTimer = (u.attackTimer || 0) + dt;

            const attackInterval = 1 / u.attackSpeed;

            if (u.attackTimer >= attackInterval) {
              commit("APPLY_DAMAGE", {
                id: target.id,
                amount: u.strength,
                time: Date.now(),
                attackerGroup: u.group,
              });

              u.attackTimer -= attackInterval;
            }

            return;
          }

          const needsPath = !u.target || !u.path || u.path.length === 0;

          if (needsPath && u.repathTimer <= 0) {
            const attackers = state.units.filter(
              (other) =>
                other.attackTarget && other.attackTarget.id === target.id,
            ).length;

            const { path, slot } = buildAttackPath(
              u.position,
              target,
              B,
              u.movementType,
              u.attackTarget.type,
              {
                slots: Math.max(ATTACK_SLOTS, attackers),
                occupied: attackSlotsOf(state.units, target.id, u.id),
              },
            );

            u.path = path;
            u.pathIndex = 0;
            u.attackSlot = slot;
            u.target = path.length > 0 ? path[path.length - 1] : null;
            u.repathTimer = path.length > 0 ? 0 : REPATH_DELAY;
          }
        }

        if (!u.target) return;

        if (!u.path || u.path.length === 0) {
          u.target = null;
          u.pathIndex = 0;
          u.targetQueue = [];
          return;
        }

        let budget = u.speed * dt;

        while (budget > 0 && u.pathIndex < u.path.length) {
          const point = u.path[u.pathIndex];
          const dx = point.x - u.position.x;
          const dy = point.y - u.position.y;
          const dist = Math.hypot(dx, dy);

          if (dist <= budget) {
            commit("SET_POSITION", { id: u.id, x: point.x, y: point.y });
            budget -= dist;
            u.pathIndex++;
          } else {
            const nx = (dx / dist) * budget;
            const ny = (dy / dist) * budget;

            let newX = u.position.x;
            let newY = u.position.y;

            if (!collidesWithBuildings(newX + nx, newY, R, B)) newX += nx;
            if (!collidesWithBuildings(newX, newY + ny, R, B)) newY += ny;

            const fixed = resolveCollisions(newX, newY, R, B);

            commit("SET_POSITION", { id: u.id, x: fixed.x, y: fixed.y });
            budget = 0;
          }
        }

        const waypoint = u.path[u.pathIndex];

        if (waypoint) {
          const distance = Math.hypot(
            waypoint.x - u.position.x,
            waypoint.y - u.position.y,
          );

          const waypointChanged = u.waypointIndex !== u.pathIndex;
          const progressed =
            waypointChanged || distance < u.waypointDistance - 0.2;

          u.waypointIndex = u.pathIndex;
          u.waypointDistance = distance;

          if (waypointChanged && u.pathIndex > 0) u.stuckCount = 0;

          u.moveTimer = progressed ? 0 : u.moveTimer + dt;
        }

        if (u.moveTimer > STUCK_TIMEOUT) {
          u.moveTimer = 0;
          u.waypointIndex = -1;
          u.path = [];
          u.pathIndex = 0;
          u.stuckCount += 1;

          if (u.stuckCount < STUCK_ATTEMPTS && u.target) {
            u.pathPending = true;
            return;
          }

          u.stuckCount = 0;
          u.pathPending = false;
          u.target = null;
          u.targetQueue = [];
          u.attackTarget = null;
          u.attackTimer = 0;
          u.attackSlot = null;
          stopGather(u);
          return;
        }

        if (u.pathIndex >= u.path.length) {
          if (u.targetQueue.length > 0) {
            u.target = u.targetQueue.shift();
            u.path = [];
            u.pathIndex = 0;
            u.pathPending = true;
            u.moveTimer = 0;
            u.waypointIndex = -1;
          } else {
            u.stuckCount = 0;
            commit("SET_TARGET", { id: u.id, target: null });
          }
        }
      });


      dispatch("removeDestroyed");

      const selectedResourceId = rootState.game.selectedResourceId;
      const stillExists =
        !selectedResourceId ||
        state.resources.some((item) => item.id === selectedResourceId);

      if (!stillExists) {
        commit("game/SET_SELECTED_RESOURCE", null, { root: true });
      }

      dispatch("checkGameResult");

      if (rootState.game.isGameOver) return;

      separateUnits(state.units, collectObstacles(state));
      dispatch("updateFog");
    },

    spawnUnit: ({ state, commit, dispatch }, payload) => {
      const { buildingId, unitType = UNIT_TYPES.SWORDSMAN.type } =
        typeof payload === "string" ? { buildingId: payload } : (payload ?? {});

      const building = state.buildings.find((item) => item.id === buildingId);

      if (!building || building.type !== "barrack") return;

      const definition = unitTypeByType(unitType);
      if (!definition) return;

      const position = findSpawnPosition(
        building,
        collectObstacles(state),
        state.units,
      );

      if (!position) return;

      const cost = definition.cost ?? {};
      const stock = groupStockTotals(state.buildings, building.group);

      if (!canAfford(stock, cost)) return;

      commit("SPEND_RESOURCES", {
        group: building.group,
        cost,
        origin: building.position,
      });

      commit("ADD_UNIT", {
        position,
        group: building.group,
        unitType: definition,
      });
      dispatch("updateFog");
    },

    sendToDepot: ({ state }, unitIds) => {
      if (!Array.isArray(unitIds) || unitIds.length === 0) return;

      unitIds.forEach((id) => {
        const u = state.units.find((unit) => unit.id === id);

        if (!u || !u.gatherer || u.carryAmount <= 0) return;

        u.forceDeliver = true;
        u.gatherDepotId = null;
        u.gatherDepotSlot = null;
        u.gatherTimer = 0;
        u.attackTarget = null;
        u.attackTimer = 0;
        u.attackSlot = null;
        u.repathTimer = 0;
        u.path = [];
        u.pathIndex = 0;
        u.pathPending = false;
        u.target = null;
        u.targetQueue = [];
        u.moveTimer = 0;
        u.waypointIndex = -1;
      });
    },

    selfDestructUnits: ({ state, commit, dispatch, rootState }, unitIds) => {
      if (rootState.game.isGameOver) return;
      if (!Array.isArray(unitIds) || unitIds.length === 0) return;

      const existingIds = unitIds.filter((id) =>
        state.units.some((unit) => unit.id === id),
      );

      if (existingIds.length === 0) return;

      commit("SELF_DESTRUCT", existingIds);
      dispatch("removeDestroyed");

      dispatch("updateFog");

      commit("game/SET_SELECTED", [], { root: true });

      dispatch("checkGameResult");
    },

    checkGameResult: ({ state, rootState, commit, dispatch }) => {
      if (rootState.game.isGameOver) return;
      if (rootState.game.mode === "editor") return;

      const condition = rootState.game.victoryCondition ?? {
        type: "annihilation",
        targetGold: 1000,
      };

      if (condition.type !== "economy" && state.activeGroups.length <= 1) {
        return;
      }

      if (condition.type === "economy") {
        const goldKind = RESOURCE_KINDS.find(
          (kind) =>
            kind.id === "gold" ||
            String(kind.label ?? "").toLowerCase() === "золото",
        );

        if (!goldKind || state.activeGroups.length === 0) return;

        const targetGold = Math.max(1, Number(condition.targetGold) || 1000);

        const winners = state.activeGroups.filter((group) => {
          const stock = groupStockTotals(state.buildings, group);
          return (stock[goldKind.id] ?? 0) >= targetGold;
        });

        if (winners.length > 0) {
          commit(
            "game/SET_GAME_RESULT",
            {
              isGameOver: true,
              winnerGroup: winners.length === 1 ? winners[0] : null,
              isDraw: winners.length > 1,
            },
            { root: true },
          );

          try {
            dispatch("stats/endSession", null, { root: true });
          } catch (e) {
            console.warn('Stats endSession failed:', e);
          }
        }

        return;
      }

      const aliveGroups = new Set(
        condition.type === "elimination"
          ? state.units.map((unit) => unit.group)
          : [
            ...state.units.map((unit) => unit.group),
            ...state.buildings.map((building) => building.group),
          ],
      );

      const alive = state.activeGroups.filter((group) =>
        aliveGroups.has(group),
      );

      if (alive.length <= 1) {
        commit(
          "game/SET_GAME_RESULT",
          {
            isGameOver: true,
            winnerGroup: alive[0] ?? null,
            isDraw: alive.length === 0,
          },
          { root: true },
        );

        try {
          dispatch("stats/endSession", null, { root: true });
        } catch (e) {
          console.warn('Stats endSession failed:', e);
        }
      }
    },
  }
}
