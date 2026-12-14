import {
  BUILDING_TYPES,
  GROUP_LIST,
  GRID_STEP,
  MOVEMENT_TYPES,
  RESOURCE_TYPES,
  TERRAIN_TYPES,
  UNIT_RADIUS,
  UNIT_TYPES,
  MARKET_DEFINITION,
} from "@/config/game";
import {
  createEmptyScenario,
  deleteSavedScenario,
  loadSavedScenarios,
  normalizeScenario,
  saveSavedScenario,
  scenarioFromMap,
} from "@/utils/scenario";
import {
  getTerrainCellAt,
  setTerrainCell,
  worldToCell,
} from "@/utils/terrainGrid";
import { getMapSize, getMapTiles } from "@/utils/worldConfig";

// Кисть местности запоминает предыдущую клетку: при перетаскивании
// между событиями мыши закрашивается весь отрезок
let lastPaintCell = null;

const paintCellLine = (from, to, resolveType) => {
  const steps = Math.max(
    Math.abs(to.column - from.column),
    Math.abs(to.row - from.row),
  );

  for (let step = 0; step <= steps; step++) {
    const t = steps === 0 ? 0 : step / steps;
    const column = Math.round(from.column + (to.column - from.column) * t);
    const row = Math.round(from.row + (to.row - from.row) * t);
    const type = resolveType(column, row);

    if (type) setTerrainCell(column, row, type);
  }
};

// Клетка занята зданием или объектом ресурсов: местность под ними не меняем,
// иначе постройка окажется на воде, а корабль на суше
const isOccupiedCell = (mapState, column, row) => {
  const origin = cellOrigin({ column, row });
  const center = {
    x: origin.x + GRID_STEP / 2,
    y: origin.y + GRID_STEP / 2,
  };

  return [...mapState.buildings, ...mapState.resources, ...mapState.markets].some((item) => {
    const width = item.width ?? item.size;
    const height = item.height ?? item.size;

    return (
      Math.abs(center.x - item.position.x) <= width / 2 &&
      Math.abs(center.y - item.position.y) <= height / 2
    );
  });
};

// Что лежит под курсором в редакторе: сначала здания, затем объекты и юниты
const objectAt = (mapState, world, unitRadius) => {
  const covers = (item) => {
    const width = item.width ?? item.size;
    const height = item.height ?? item.size;

    return (
      Math.abs(world.x - item.position.x) <= width / 2 &&
      Math.abs(world.y - item.position.y) <= height / 2
    );
  };

  const building = mapState.buildings.find(covers);
  if (building) return { kind: "building", id: building.id };

  const resource = mapState.resources.find(covers);
  if (resource) return { kind: "resource", id: resource.id };

  const market = mapState.markets.find(covers);
  if (market) return { kind: "market", id: market.id };

  const unit = mapState.units.find(
    (item) =>
      Math.hypot(item.position.x - world.x, item.position.y - world.y) <=
      unitRadius,
  );
  if (unit) return { kind: "unit", id: unit.id };

  return null;
};

// Юнит встаёт по сетке карты: так же, как в сценарии
const snapUnitPosition = (world) => ({
  x: Math.round(world.x / GRID_STEP) * GRID_STEP,
  y: Math.round(world.y / GRID_STEP) * GRID_STEP,
});

// Левый верхний угол клетки местности в мировых координатах.
// Объекты ресурсов ставятся от клетки: так же их хранит сценарий
const cellOrigin = (cell) => ({
  x: -getMapSize() / 2 + cell.column * GRID_STEP,
  y: -getMapSize() / 2 + cell.row * GRID_STEP,
});

const buildingDefinition = (type) =>
  BUILDING_TYPES.find((item) => item.type === type) ?? BUILDING_TYPES[0];

const resourceDefinition = (type) =>
  type === MARKET_DEFINITION.type
    ? MARKET_DEFINITION
    : RESOURCE_TYPES.find((item) => item.type === type) ?? RESOURCE_TYPES[0];

const unitDefinition = (type) =>
  UNIT_TYPES[String(type).toUpperCase()] ?? UNIT_TYPES.SWORDSMAN;

export default {
  namespaced: true,

  state: () => ({
    // Карта, которую сейчас редактируем: id, имя и сторона карты
    scenario: null,
    // Сохранённые карты из localStorage
    saved: [],
    // Инструмент: местность, юнит, здание, объект ресурсов или ластик
    tool: "terrain",
    terrainType: TERRAIN_TYPES.WATER,
    unitType: UNIT_TYPES.SWORDSMAN.type,
    unitMovement: MOVEMENT_TYPES.LAND,
    buildingType: BUILDING_TYPES[0].type,
    buildingOrientation: "vertical",
    resourceType: RESOURCE_TYPES[0].type,
    faction: GROUP_LIST[0].id,
    message: "",
  }),

  getters: {
    // Определение выбранного здания с учётом поворота корабля
    currentBuilding: (state) => {
      const definition = buildingDefinition(state.buildingType);
      const horizontal =
        definition.type === "ship" &&
        state.buildingOrientation === "horizontal";

      return horizontal
        ? { ...definition, width: definition.height, height: definition.width }
        : definition;
    },
    currentResource: (state) => resourceDefinition(state.resourceType),
    currentUnit: (state) => unitDefinition(state.unitType),
    savedScenarios: (state) => state.saved,

    // Куда встанет объект под курсором: центр в мировых координатах и
    // доступность места. Одна логика для превью и для постановки
    placement: (state, getters, rootState, rootGetters) => (world) => {
      if (!world) return null;

      if (state.tool === "building") {
        const definition = getters.currentBuilding;
        const ghost = rootGetters["map/getGhost"](
          world,
          definition,
          state.faction,
        );

        if (!ghost) return null;

        return {
          x: ghost.x,
          y: ghost.y,
          width: ghost.width,
          height: ghost.height,
          valid: ghost.placeable,
        };
      }

      if (state.tool === "unit") {
        const position = snapUnitPosition(world);
        const limit = getMapSize() / 2;
        const terrain = getTerrainCellAt(position.x, position.y);
        const needsWater = state.unitMovement === MOVEMENT_TYPES.WATER;
        // Юнит ставится только на свою местность: иначе он не сдвинется с места
        const terrainOk =
          terrain === null ||
          terrain === (needsWater ? TERRAIN_TYPES.WATER : TERRAIN_TYPES.LAND);

        return {
          x: position.x,
          y: position.y,
          width: GRID_STEP,
          height: GRID_STEP,
          valid:
            Math.abs(position.x) <= limit &&
            Math.abs(position.y) <= limit &&
            terrainOk,
        };
      }

      if (state.tool === "resource") {
        const definition = getters.currentResource;
        const size = definition.width ?? definition.size;
        const origin = cellOrigin(worldToCell(world.x, world.y));

        return {
          x: origin.x + (size / 2) * GRID_STEP,
          y: origin.y + (size / 2) * GRID_STEP,
          width: size * GRID_STEP,
          height: size * GRID_STEP,
          valid: rootGetters["map/canPlace"](origin, definition),
        };
      }

      return null;
    },
  },

  mutations: {
    SET_SCENARIO: (state, scenario) => {
      state.scenario = scenario;
    },

    SET_SCENARIO_NAME: (state, name) => {
      if (state.scenario) state.scenario = { ...state.scenario, name };
    },

    SET_SAVED: (state, saved) => {
      state.saved = saved;
    },

    SET_TOOL: (state, tool) => {
      state.tool = tool;
    },

    SET_TERRAIN_TYPE: (state, type) => {
      state.terrainType = type;
    },

    SET_UNIT_TYPE: (state, type) => {
      state.unitType = type;
    },

    SET_UNIT_MOVEMENT: (state, movement) => {
      state.unitMovement = movement;
    },

    SET_BUILDING_TYPE: (state, type) => {
      state.buildingType = type;
    },

    SET_BUILDING_ORIENTATION: (state, orientation) => {
      state.buildingOrientation = orientation;
    },

    SET_RESOURCE_TYPE: (state, type) => {
      state.resourceType = type;
    },

    SET_FACTION: (state, faction) => {
      state.faction = faction;
    },

    SET_MESSAGE: (state, message) => {
      state.message = message;
    },

    SET_VICTORY_CONDITION: (state, condition) => {
      if (!state.scenario) return;

      state.scenario = {
        ...state.scenario,
        victoryCondition: {
          ...condition,
        },
      };
    },
  },

  actions: {
    refreshSaved: ({ commit }) => {
      commit("SET_SAVED", loadSavedScenarios());
    },

    setScenarioName: ({ commit }, name) => {
      commit("SET_SCENARIO_NAME", name);
    },

    // Карта приводится к рабочему виду и сразу грузится в мир:
    // дальше редактор работает с состоянием карты так же, как игра
    applyScenario: ({ commit, dispatch }, raw) => {
      const scenario = normalizeScenario(raw);

      dispatch("game/resetForScenario", null, { root: true });
      dispatch("map/loadScenario", scenario, { root: true });

      commit("SET_SCENARIO", {
        id: scenario.id,
        name: scenario.name,
        tiles: scenario.tiles,
        victoryCondition: scenario.victoryCondition,
      });
      commit("SET_FACTION", scenario.groups[0]?.id ?? GROUP_LIST[0].id);
      commit("SET_MESSAGE", "");

      return scenario;
    },

    setVictoryCondition: ({ commit, state }, condition) => {
      if (!state.scenario) return;

      commit("SET_VICTORY_CONDITION", condition);
    },

    // Новая карта: N секций на сторону и 2 или 3 фракции
    createScenario: ({ dispatch, commit }, { name, tiles, factions }) => {
      const scenario = createEmptyScenario({ name, tiles, factions });

      commit("SET_TOOL", "terrain");

      return dispatch("applyScenario", scenario);
    },

    openSaved: ({ state, dispatch }, id) => {
      const saved = state.saved.find((item) => item.id === id);

      return saved ? dispatch("applyScenario", saved) : null;
    },

    // Сохранение карты из текущего состояния мира
    saveScenario: ({ rootState, commit, dispatch }) => {
      const meta = rootState.editor.scenario;

      if (!meta) return;

      const scenario = scenarioFromMap(rootState.map, meta);

      if (!saveSavedScenario(scenario)) {
        commit("SET_MESSAGE", "Не удалось сохранить карту");
        return;
      }

      commit("SET_SCENARIO", {
        ...meta,
        name: scenario.name,
        tiles: scenario.tiles,
        victoryCondition: scenario.victoryCondition,
      });
      dispatch("refreshSaved");
      commit("SET_MESSAGE", `Сохранено: ${scenario.name}`);
    },

    removeSaved: ({ dispatch }, id) => {
      deleteSavedScenario(id);
      dispatch("refreshSaved");
    },

    // Правка фракции: подпись и цвет
    updateGroup: ({ commit, rootState }, { id, field, value }) => {
      const groups = rootState.map.groups.map((group) => {
        if (group.id !== id) return group;
        if (field === "label") return { ...group, label: value };
        if (field === "color") return { ...group, color: value };

        return group;
      });

      commit("map/SET_GROUPS", groups, { root: true });
    },

    // Стартовые ресурсы фракции: при запуске лягут в её склады
    updateGroupResource: ({ commit, rootState }, { id, kind, value }) => {
      const amount = Math.max(0, Math.round(Number(value) || 0));

      const groups = rootState.map.groups.map((group) =>
        group.id === id
          ? { ...group, resources: { ...group.resources, [kind]: amount } }
          : group,
      );

      commit("map/SET_GROUPS", groups, { root: true });
    },

    // Кисть местности: закрашивает всё, что кисть прошла с прошлого события
    paintTerrain: ({ state, rootState }, { world, type }) => {
      const cell = worldToCell(world.x, world.y);
      const from = lastPaintCell ?? cell;
      const paintType = type ?? state.terrainType;

      paintCellLine(from, cell, (column, row) =>
        isOccupiedCell(rootState.map, column, row) ? null : paintType,
      );

      lastPaintCell = cell;
    },

    endPaint: () => {
      lastPaintCell = null;
    },

    // Постановка юнита, здания или объекта ресурсов под курсором
    placeObject: ({ state, commit, getters }, { world }) => {
      const placement = getters.placement(world);

      // Место занято или вне карты — ничего не ставим
      if (!placement || !placement.valid) return;

      if (state.tool === "unit") {
        commit(
          "map/ADD_UNIT",
          {
            position: { x: placement.x, y: placement.y },
            group: state.faction,
            movementType: state.unitMovement,
            unitType: unitDefinition(state.unitType),
          },
          { root: true },
        );

        return;
      }

      if (state.tool === "building") {
        const definition = getters.currentBuilding;

        commit(
          "map/ADD_BUILDING",
          {
            type: definition.type,
            size: definition.size,
            width: definition.width,
            height: definition.height,
            group: state.faction,
            position: { x: placement.x, y: placement.y },
          },
          { root: true },
        );
        return;
      }

      if (state.tool === "resource") {
        const definition = getters.currentResource;
        const cell = worldToCell(world.x, world.y);

        if (definition.type === MARKET_DEFINITION.type) {
          commit(
            "map/ADD_MARKET",
            {
              x: cell.column - getMapTiles() / 2,
              y: cell.row - getMapTiles() / 2,
            },
            { root: true },
          );
          return;
        }

        // Сценарий хранит объекты в координатах от центра карты
        commit(
          "map/ADD_RESOURCE",
          {
            type: definition.type,
            x: cell.column - getMapTiles() / 2,
            y: cell.row - getMapTiles() / 2,
          },
          { root: true },
        );
      }
    },

    // Ластик: удаляет объект под курсором, иначе возвращает клетку в сушу
    eraseObject: ({ rootState, commit, dispatch }, { world }) => {
      const found = objectAt(rootState.map, world, UNIT_RADIUS + 8);

      if (!found) {
        dispatch("paintTerrain", { world, type: TERRAIN_TYPES.LAND });
        return;
      }

      const mutations = {
        unit: "map/REMOVE_UNIT",
        building: "map/REMOVE_BUILDING",
        resource: "map/REMOVE_RESOURCE",
        market: "map/REMOVE_MARKET",
      };

      commit(mutations[found.kind], found.id, { root: true });
    },
  },
};
