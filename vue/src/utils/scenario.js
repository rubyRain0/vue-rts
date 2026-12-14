import {
  BUILDING_TYPES,
  DEFAULT_MAP_TILES,
  GROUP_LIST,
  GRID_STEP,
  RESOURCE_KINDS,
  MARKET_DEFINITION,
  TERRAIN_BY_CHAR,
  TERRAIN_CHARS,
  TERRAIN_TYPES,
  MOVEMENT_TYPES,
  resourceTypeById,
} from "@/config/game";
import { clampMapTiles, getMapTiles } from "@/utils/worldConfig";
import { terrainRows } from "@/utils/terrainGrid";

/**
 * Сценарии редактора и встроенные живут в одном формате:
 * карта NxN секций, местность строками символов, объекты и фракции списками.
 */
export const SCENARIO_VERSION = 2;

// Сценарии редактора хранятся в localStorage браузера
const STORAGE_KEY = "rts.scenarios.v1";

/**
 * Пустая карта: суша NxN без объектов.
 */
export const emptyTerrain = (tiles) =>
  Array.from({ length: tiles }, () => Array(tiles).fill(TERRAIN_TYPES.LAND));

/**
 * Местность в символах: строка на ряд ('g' - суша, 'w' - вода).
 */
export const terrainToChars = (terrain) =>
  terrain.map((row) =>
    row
      .map((type) => TERRAIN_CHARS[type] ?? TERRAIN_CHARS[TERRAIN_TYPES.LAND])
      .join(""),
  );

/**
 * Строки символов обратно в ряды типов местности.
 */
export const charsToTerrain = (rows, tiles) => {
  const terrain = emptyTerrain(tiles);

  rows.forEach((line, rowIndex) => {
    if (rowIndex >= tiles) return;

    const chars = String(line ?? "");

    for (let column = 0; column < tiles; column++) {
      const type = TERRAIN_BY_CHAR[chars[column]];

      if (type) terrain[rowIndex][column] = type;
    }
  });

  return terrain;
};

const emptyResources = () =>
  RESOURCE_KINDS.reduce((resources, kind) => {
    resources[kind.id] = 0;

    return resources;
  }, {});

/**
 * Стандартные нации: подписи и цвета берём из конфигурации.
 * Сколько запрошено, но не меньше двух и не больше числа заготовок.
 */
export const defaultGroups = (count = 3) => {
  const size = Math.min(GROUP_LIST.length, Math.max(2, Number(count) || 3));

  return GROUP_LIST.slice(0, size).map((group) => ({
    id: group.id,
    label: group.label,
    color: group.color,
    resources: emptyResources(),
  }));
};

/** По умолчанию каждая отдельная нация враждует со всеми остальными. */
export const defaultRelations = (groups = []) => {
  const relations = {};

  groups.forEach((group) => {
    relations[group.id] = {};

    groups.forEach((other) => {
      if (group.id !== other.id) relations[group.id][other.id] = "enemy";
    });
  });

  return relations;
};

/** Нормализует отношения и зеркально синхронизирует каждую пару наций. */
export const normalizeRelations = (rawRelations, groups) => {
  const relations = defaultRelations(groups);

  groups.forEach((group, index) => {
    groups.slice(index + 1).forEach((other) => {
      const value =
        rawRelations?.[group.id]?.[other.id] ??
        rawRelations?.[other.id]?.[group.id];
      const relation = value === "ally" ? "ally" : "enemy";

      relations[group.id][other.id] = relation;
      relations[other.id][group.id] = relation;
    });
  });

  return relations;
};

const normalizeGroupResources = (resources) =>
  RESOURCE_KINDS.reduce((result, kind) => {
    const amount = Math.round(Number(resources?.[kind.id]) || 0);

    result[kind.id] = Math.max(0, amount);

    return result;
  }, {});

const normalizeGroups = (groups) => {
  const source =
    Array.isArray(groups) && groups.length > 0 ? groups : defaultGroups();

  return source.map((group, index) => {
    const preset =
      GROUP_LIST.find((item) => item.id === group.id) ??
      GROUP_LIST[index] ??
      GROUP_LIST[0];

    return {
      id: group.id ?? preset.id,
      label: group.label || preset.label,
      color: group.color || preset.color,
      resources: normalizeGroupResources(group.resources),
    };
  });
};

const normalizeVictoryCondition = (condition) => {
  const allowedTypes = ["elimination", "annihilation", "economy"];

  return {
    type: allowedTypes.includes(condition?.type)
      ? condition.type
      : "annihilation",
    targetGold: Math.max(1, Math.round(Number(condition?.targetGold) || 1000)),
  };
};

// Старый формат встроенных сценариев: [x, y, group, movementType, type]
const TUPLE_MOVEMENT = MOVEMENT_TYPES.LAND;

const normalizeUnits = (units) =>
  (Array.isArray(units) ? units : [])
    .map((unit) => {
      if (Array.isArray(unit)) {
        const [x, y, group, movementType, type] = unit;

        return {
          x,
          y,
          group: group ?? GROUP_LIST[0].id,
          movementType: movementType ?? TUPLE_MOVEMENT,
          type: type ?? null,
        };
      }

      return {
        x: unit.x,
        y: unit.y,
        group: unit.group ?? GROUP_LIST[0].id,
        movementType: unit.movementType ?? TUPLE_MOVEMENT,
        type: unit.type ?? null,
      };
    })
    .filter((unit) => Number.isFinite(unit.x) && Number.isFinite(unit.y));

const normalizeBuildings = (buildings) =>
  (Array.isArray(buildings) ? buildings : [])
    .filter((item) => BUILDING_TYPES.some((type) => type.type === item?.type))
    .map((item) => ({
      type: item.type,
      x: item.x,
      y: item.y,
      group: item.group ?? GROUP_LIST[0].id,
      orientation:
        item.orientation === "horizontal" ? "horizontal" : "vertical",
    }))
    .filter((item) => Number.isFinite(item.x) && Number.isFinite(item.y));

const normalizeResources = (resources) =>
  (Array.isArray(resources) ? resources : [])
    .filter((item) => Boolean(resourceTypeById(item?.type)))
    .map((item) => ({ type: item.type, x: item.x, y: item.y }))
    .filter((item) => Number.isFinite(item.x) && Number.isFinite(item.y));

const normalizeMarkets = (markets) =>
  (Array.isArray(markets) ? markets : [])
    .map((item) => ({ x: Number(item?.x), y: Number(item?.y) }))
    .filter((item) => Number.isFinite(item.x) && Number.isFinite(item.y));

// Местность сценария может быть и символами, и рядами типов
const terrainFromRaw = (rows, tiles) => {
  const allArrays = rows.every((row) => Array.isArray(row));

  const chars = allArrays
    ? rows.map((row) => terrainToChars([row])[0])
    : rows.map((row) => String(row ?? ""));

  return charsToTerrain(chars, tiles);
};

/**
 * Приведение сценария к рабочему виду: понимает и старый формат кортежей,
 * и сохранённые карты редактора. Местность возвращается рядами типов.
 */
export const normalizeScenario = (raw) => {
  const tiles = clampMapTiles(raw?.tiles ?? DEFAULT_MAP_TILES);
  const storedTerrain = Array.isArray(raw?.terrain) ? raw.terrain : null;
  const groups = normalizeGroups(raw?.groups);

  return {
    id: raw?.id ?? `custom_${Date.now()}`,
    name: raw?.name || "Без названия",
    editor: Boolean(raw?.editor),
    tiles,
    groups,
    relations: normalizeRelations(raw?.relations, groups),
    terrain: storedTerrain
      ? terrainFromRaw(storedTerrain, tiles)
      : emptyTerrain(tiles),
    units: normalizeUnits(raw?.units),
    buildings: normalizeBuildings(raw?.buildings),
    resources: normalizeResources(raw?.resources),
    markets: normalizeMarkets(raw?.markets),
    victoryCondition: normalizeVictoryCondition(raw?.victoryCondition),
  };
};

/**
 * Новая пустая карта от редактора: NxN секций суши и нужное число наций.
 */
export const createEmptyScenario = ({ name, tiles, factions = 3 } = {}) => {
  const size = clampMapTiles(tiles ?? DEFAULT_MAP_TILES);
  const groups = defaultGroups(factions);

  return {
    id: `custom_${Date.now()}`,
    name: (name ?? "").trim() || "Новый сценарий",
    version: SCENARIO_VERSION,
    editor: true,
    tiles: size,
    groups,
    relations: defaultRelations(groups),
    terrain: terrainToChars(emptyTerrain(size)),
    units: [],
    buildings: [],
    resources: [],
    markets: [],
    victoryCondition: normalizeVictoryCondition(),
  };
};

// Центр объекта в клетках -> координата сетки, по которой он снова встанет
// на то же место (обратное к snapToGrid)
const tileOfCenter = (center, size) => center / GRID_STEP - size / 2;

/**
 * Сценарий из текущего состояния карты — так редактор сохраняет карту.
 */
export const scenarioFromMap = (state, meta = {}) => ({
  id: meta.id ?? `custom_${Date.now()}`,
  name: (meta.name ?? "").trim() || "Без названия",
  version: SCENARIO_VERSION,
  editor: true,
  tiles: getMapTiles(),
  groups: state.groups.map((group) => ({
    id: group.id,
    label: group.label,
    color: group.color,
    resources: normalizeGroupResources(group.resources),
  })),
  relations: normalizeRelations(state.relations, state.groups),
  terrain: terrainToChars(terrainRows()),
  units: state.units.map((unit) => ({
    type: unit.type,
    group: unit.group,
    movementType: unit.movementType,
    x: unit.position.x / GRID_STEP,
    y: unit.position.y / GRID_STEP,
  })),
  buildings: state.buildings.map((building) => {
    const definition = BUILDING_TYPES.find(
      (type) => type.type === building.type,
    );
    const width = (building.width ?? building.size) / GRID_STEP;
    const height = (building.height ?? building.size) / GRID_STEP;
    // Корабль повёрнут, если его габариты не совпадают с описанием типа
    const horizontal =
      Boolean(definition) &&
      definition.width !== definition.height &&
      width === definition.height &&
      height === definition.width;

    return {
      type: building.type,
      group: building.group,
      orientation: horizontal ? "horizontal" : "vertical",
      x: tileOfCenter(building.position.x, width),
      y: tileOfCenter(building.position.y, height),
    };
  }),
  resources: state.resources.map((item) => {
    const width = (item.width ?? item.size) / GRID_STEP;
    const height = (item.height ?? item.size) / GRID_STEP;

    return {
      type: item.type,
      x: tileOfCenter(item.position.x, width),
      y: tileOfCenter(item.position.y, height),
    };
  }),
  markets: state.markets.map((item) => ({
    x: tileOfCenter(item.position.x, MARKET_DEFINITION.size),
    y: tileOfCenter(item.position.y, MARKET_DEFINITION.size),
  })),
  victoryCondition: normalizeVictoryCondition(meta.victoryCondition),
});

/**
 * Сценарии редактора из localStorage.
 */
export const loadSavedScenarios = () => {
  try {
    const raw = JSON.parse(
      globalThis.localStorage?.getItem(STORAGE_KEY) ?? "[]",
    );

    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
};

const writeSavedScenarios = (list) => {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(list));

    return true;
  } catch {
    return false;
  }
};

/**
 * Сохранение сценария: карта с тем же id перезаписывается.
 */
export const saveSavedScenario = (scenario) => {
  const list = loadSavedScenarios().filter((item) => item.id !== scenario.id);

  list.push(scenario);

  return writeSavedScenarios(list);
};

/**
 * Удаление сценария редактора.
 */
export const deleteSavedScenario = (id) => {
  const list = loadSavedScenarios().filter((item) => item.id !== id);

  return writeSavedScenarios(list);
};
