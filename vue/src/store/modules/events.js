import { EVENT_TYPE, DRAG_THRESHOLD, UNIT_RADIUS } from "@/config/game";
import { BUILDING_TYPES } from "@/config/game";


let nextEventId = 1;

// Применённые события: повторный пересчёт кадра не должен применять их дважды,
// иначе спавн юнитов и списание ресурсов сработают по два раза
const appliedEventIds = new Set();
const APPLIED_EVENTS_LIMIT = 512;

const isApplied = (id) => appliedEventIds.has(id);

const markApplied = (id) => {
  appliedEventIds.add(id);

  // Держим набор коротким: применённые события уже удалены из очереди
  if (appliedEventIds.size > APPLIED_EVENTS_LIMIT) {
    appliedEventIds.delete(appliedEventIds.values().next().value);
  }
};

const findTargetAtPosition = (world, units, buildings, resources, markets = []) => {
  // Небольшой запас к радиусу: модель юнита маленькая, клик не должен быть снайперским
  const CLICK_PADDING = 3;

  const unit = units.find((u) => {
    const distance = Math.hypot(u.position.x - world.x, u.position.y - world.y);

    return distance <= UNIT_RADIUS + CLICK_PADDING;
  });

  if (unit) return { ...unit, targetType: "unit" };

  const building = buildings.find((b) => {
    const width = b.width ?? b.size;
    const height = b.height ?? b.size;

    return (
      Math.abs(world.x - b.position.x) <= width / 2 &&
      Math.abs(world.y - b.position.y) <= height / 2
    );
  });

  if (building) return { ...building, targetType: "building" };

  const market = markets.find((item) => {
    const width = item.width ?? item.size;
    const height = item.height ?? item.size;

    return (
      Math.abs(world.x - item.position.x) <= width / 2 &&
      Math.abs(world.y - item.position.y) <= height / 2
    );
  });

  if (market) return { ...market, targetType: "market" };

  // Объекты с ресурсами — цель для добычи рабочих
  const resource = resources.find((r) => {
    const width = r.width ?? r.size;
    const height = r.height ?? r.size;

    return (
      Math.abs(world.x - r.position.x) <= width / 2 &&
      Math.abs(world.y - r.position.y) <= height / 2
    );
  });

  if (resource) return { ...resource, targetType: "resource" };

  return null;
};

const canAttackTarget = (unit, target, relation) => {
  // Ресурсы добывают, а рынок служит только для обмена.
  if (["resource", "market"].includes(target.targetType)) return false;

  if (unit.group === target.group || relation !== "enemy") return false;

  const targetMovementType =
    target.targetType === "unit"
      ? target.movementType
      : target.type === "ship"
        ? "water"
        : "land";

  // Дальний бой: может атаковать цели любого типа движения
  if (unit.attackRange && unit.attackRange > 50) return true;

  // Ближний бой: только цели того же типа движения
  return unit.movementType === targetMovementType;
};

// Модуль: очередь текущих событий, накопленных за кадр
export default {
  namespaced: true,

  state: () => ({
    queue: [],
  }),

  getters: {
    getEvents: (state) => state.queue,
  },

  mutations: {
    PUSH_EVENT: (state, event) => {
      state.queue.push(event);
    },

    CLEAR_EVENTS: (state) => {
      state.queue = [];
    },
  },

  actions: {
    // Постановка события в очередь — применяется при пересчёте кадра
    pushEvent: ({ commit }, { type, payload }) => {
      commit("PUSH_EVENT", { id: nextEventId++, type, payload });
    },

    clearEvents: ({ commit }) => {
      commit("CLEAR_EVENTS");
    },

    // Применение всех событий кадра к элементам карты
    applyEvents: ({ state, rootState, rootGetters, commit, dispatch }) => {
      state.queue.forEach((event) => {
        if (isApplied(event.id)) return;

        if (
          rootState.game.isPaused &&
          [
            EVENT_TYPE.MOVE_UNITS,
            EVENT_TYPE.BUILD_BUILDING,
            EVENT_TYPE.SPAWN_UNIT,
            EVENT_TYPE.GATHER_RESOURCE,
            EVENT_TYPE.MARKET_TARGET,
          ].includes(event.type)
        ) {
          return;
        }

        markApplied(event.id);

        if (event.type === EVENT_TYPE.SELECT_UNITS) {
          commit("game/SET_SELECTED", event.payload.unitIds, { root: true });
          return;
        }

        if (event.type === EVENT_TYPE.SELECT_BUILDING) {
          commit("game/SET_SELECTED_BUILDING", event.payload.buildingId, {
            root: true,
          });
          return;
        }

        if (event.type === EVENT_TYPE.SELECT_RESOURCE) {
          commit("game/SET_SELECTED_RESOURCE", event.payload.resourceId, {
            root: true,
          });
          return;
        }

        if (event.type === EVENT_TYPE.SELECT_MARKET) {
          commit("game/SET_SELECTED_MARKET", event.payload.marketId, {
            root: true,
          });
          return;
        }

        if (event.type === EVENT_TYPE.MOVE_UNITS) {
          const { unitIds, target } = event.payload;
          // Формация считается геттером: dispatch вернул бы Promise
          const slots = rootGetters["map/getMoveSlots"]({ unitIds, target });
          slots.forEach(({ id, target: slot }) => {
            commit("map/SET_TARGET", { id, target: slot }, { root: true });
          });
          return;
        }

        if (event.type === EVENT_TYPE.ATTACK_TARGET) {
          const { unitIds, targetId, targetType } = event.payload;

          commit(
            "map/SET_ATTACK_TARGET",
            { unitIds, targetId, targetType },
            { root: true },
          );

          return;
        }

        if (event.type === EVENT_TYPE.GATHER_RESOURCE) {
          const { unitIds, resourceId } = event.payload;

          commit(
            "map/SET_GATHER_TARGET",
            { unitIds, resourceId },
            { root: true },
          );

          return;
        }

        if (event.type === EVENT_TYPE.MARKET_TARGET) {
          const { unitIds, marketId } = event.payload;

          commit("map/SET_MARKET_TARGET", { unitIds, marketId }, { root: true });
          return;
        }

        if (event.type === EVENT_TYPE.ZOOM_CAMERA) {
          commit("game/PUSH_ZOOM", event.payload, { root: true });
          return;
        }

        if (event.type === EVENT_TYPE.BUILD_BUILDING) {
          const { type, size, width, height, world, group } = event.payload;

          const definition = BUILDING_TYPES.find((b) => b.type === type);
          if (!definition) return;

          const orientedType = {
            ...definition,
            width: width ?? definition.width,
            height: height ?? definition.height,
          };

          const ghost = rootGetters["map/getGhost"](world, orientedType, group);

          // Место занято или у группы не хватает материалов:
          // ничего не строим и ничего не списываем
          if (!ghost || !ghost.placeable || !ghost.affordable) return;

          commit(
            "map/SPEND_RESOURCES",
            {
              group,
              // Цена с учётом восстановления: склад без складов у группы бесплатен
              cost: rootGetters["map/getBuildCost"](group, type),
              origin: { x: ghost.x, y: ghost.y },
            },
            { root: true },
          );

          commit(
            "map/ADD_BUILDING",
            {
              type,
              size,
              width,
              height,
              group,
              position: { x: ghost.x, y: ghost.y },
            },
            { root: true },
          );
          dispatch("map/updateFog", null, { root: true });
        }

        if (event.type === EVENT_TYPE.SPAWN_UNIT) {
          dispatch("map/spawnUnit", event.payload, { root: true });
        }
      });
    },

    // Наведение курсора: нужно для призрака здания в режиме строительства
    updateCursor: ({ commit }, point) => {
      commit("game/SET_CURSOR", point, { root: true });
    },

    // События ввода: клавиши камеры
    keyDown: ({ commit, dispatch }, key) => {
      if (key === "Escape") {
        commit("game/SET_BUILD_TYPE", null, { root: true });
        return;
      }
      if (key === "F5") {
        dispatch("save/saveGame", 0);
        return;
      }
      if (key === "F9") {
        dispatch("save/loadGame", 0);
        return;
      }
      commit("game/SET_KEY", { key, pressed: true }, { root: true });
    },

    keyUp: ({ commit }, key) => {
      commit("game/SET_KEY", { key, pressed: false }, { root: true });
    },

    // События ввода: выделение ЛКМ
    startDrag: ({ commit }, point) => {
      commit("game/START_DRAG", point, { root: true });
    },

    updateDrag: ({ commit }, point) => {
      commit(
        "game/UPDATE_DRAG",
        { point, threshold: DRAG_THRESHOLD },
        { root: true },
      );
    },

    endDrag: ({ rootState, rootGetters, dispatch }) => {
      if (!rootState.game.drag.start) return;

      if (rootState.game.buildType) {
        dispatch("placeBuilding", rootState.game.drag.current);
        dispatch("game/endDrag", null, { root: true });
        return;
      }

      const r = rootGetters["game/getSelectionRect"];
      dispatch("pushEvent", {
        type: EVENT_TYPE.SELECT_UNITS,
        payload: { unitIds: rootGetters["map/getUnitIdsByRect"](r) },
      });
      dispatch("pushEvent", {
        type: EVENT_TYPE.SELECT_BUILDING,
        payload: { buildingId: null },
      });
      dispatch("game/endDrag", null, { root: true });
    },

    // События ввода: колесо — точка мира под курсором запоминается до пересчёта кадра
    wheel: ({ rootGetters, dispatch }, { cursor, deltaY }) => {
      const worldBefore = rootGetters["game/getWorldByScreen"](cursor);
      dispatch("pushEvent", {
        type: EVENT_TYPE.ZOOM_CAMERA,
        payload: { cursor, worldBefore, deltaY },
      });
    },

    // События ввода: клик ЛКМ по юниту
    clickUnit: ({ dispatch }, unitId) => {
      dispatch("pushEvent", {
        type: EVENT_TYPE.SELECT_UNITS,
        payload: { unitIds: [unitId] },
      });
    },

    // События ввода: клик ЛКМ по зданию — показываем его характеристики
    clickBuilding: ({ dispatch }, buildingId) => {
      dispatch("pushEvent", {
        type: EVENT_TYPE.SELECT_BUILDING,
        payload: { buildingId },
      });
    },

    // События ввода: клик ЛКМ по объекту с ресурсами — показываем остаток
    clickResource: ({ dispatch }, resourceId) => {
      dispatch("pushEvent", {
        type: EVENT_TYPE.SELECT_RESOURCE,
        payload: { resourceId },
      });
    },

    // События ввода: клик ЛКМ по рынку — выделяем его рамкой
    clickMarket: ({ dispatch }, marketId) => {
      dispatch("pushEvent", {
        type: EVENT_TYPE.SELECT_MARKET,
        payload: { marketId },
      });
    },

    // Событие спавна: тип юнита выбирается в панели казармы
    spawnUnit: ({ rootState, dispatch }, payload) => {
      if (rootState.game.isPaused) return;

      // Совместимость с прежним вызовом spawnUnit(buildingId)
      const { buildingId, unitType } =
        typeof payload === "string" ? { buildingId: payload } : (payload ?? {});

      dispatch("pushEvent", {
        type: EVENT_TYPE.SPAWN_UNIT,
        payload: { buildingId, unitType },
      });
    },

    // Строительство: выбранный тип здания в панели, повторный выбор отменяет режим
    pickBuilding: ({ rootState, commit }, type) => {
      const next = rootState.game.buildType === type ? null : type;
      commit("game/SET_BUILD_TYPE", next, { root: true });
    },

    // Группа, от имени которой ставим здания (свои или вражеские)
    setBuildGroup: ({ commit }, group) => {
      commit("game/SET_BUILD_GROUP", group, { root: true });
    },

    // Постановка здания по клику ЛКМ: событие применяется при пересчёте кадра
    placeBuilding: ({ rootState, rootGetters, commit, dispatch }, cursor) => {
      const type = rootState.game.buildType;
      if (!type) return;
      if (rootState.game.isPaused) return;

      const world = rootGetters["game/getWorldByScreen"](cursor);

      const horizontal =
        type.type === "ship" &&
        rootState.game.buildOrientation === "horizontal";

      const orientedType = horizontal
        ? { ...type, width: type.height, height: type.width }
        : type;

      const ghost = rootGetters["map/getGhost"](
        world,
        orientedType,
        rootState.game.buildGroup,
      );

      // Место занято или не хватает материалов: событие не создаём
      if (!ghost || !ghost.placeable || !ghost.affordable) return;

      dispatch("pushEvent", {
        type: EVENT_TYPE.BUILD_BUILDING,
        payload: {
          type: type.type,
          size: type.size,
          width: orientedType.width,
          height: orientedType.height,
          world,
          group: rootState.game.buildGroup,
        },
      });

      commit("game/SET_BUILD_TYPE", null, { root: true });
    },

    moveSelected: (
      { rootState, rootGetters, commit, dispatch },
      { cursor, isShift },
    ) => {
      if (rootState.game.isPaused) return;
      if (rootState.game.buildType) {
        commit("game/SET_BUILD_TYPE", null, { root: true });
        return;
      }

      const unitIds = rootState.game.selectedUnitIds;
      if (unitIds.length === 0) return;

      const target = rootGetters["game/getWorldByScreen"](cursor);
      const targetObject = findTargetAtPosition(
        target,
        rootState.map.units,
        rootState.map.buildings,
        rootState.map.resources,
        rootState.map.markets,
      );

      if (targetObject?.targetType === "market") {
        const visitors = rootState.map.units.filter(
          (unit) =>
            unitIds.includes(unit.id) &&
            unit.group === rootState.game.buildGroup,
        );

        if (visitors.length > 0) {
          dispatch("pushEvent", {
            type: EVENT_TYPE.MARKET_TARGET,
            payload: {
              unitIds: visitors.map((unit) => unit.id),
              marketId: targetObject.id,
            },
          });
        }

        return;
      }

      // ПКМ по объекту с ресурсами: рабочие из выделения начинают добычу
      if (targetObject && targetObject.targetType === "resource") {
        const gatherers = rootState.map.units.filter(
          (unit) => unitIds.includes(unit.id) && unit.gatherer,
        );

        if (gatherers.length > 0) {
          dispatch("pushEvent", {
            type: EVENT_TYPE.GATHER_RESOURCE,
            payload: {
              unitIds: gatherers.map((unit) => unit.id),
              resourceId: targetObject.id,
            },
          });
          return;
        }
      }

      if (targetObject) {
        const compatibleUnits = rootState.map.units.filter(
          (unit) =>
            unitIds.includes(unit.id) &&
            canAttackTarget(
              unit,
              targetObject,
              rootGetters["map/getRelation"](unit.group, targetObject.group),
            ),
        );

        if (compatibleUnits.length > 0) {
          dispatch("pushEvent", {
            type: EVENT_TYPE.ATTACK_TARGET,
            payload: {
              unitIds: compatibleUnits.map((unit) => unit.id),
              targetId: targetObject.id,
              targetType: targetObject.targetType,
            },
          });
          return;
        }
      }

      if (isShift) {
        unitIds.forEach((id) => {
          commit("map/ADD_TARGET_TO_QUEUE", { id, target }, { root: true });
        });
      } else {
        dispatch("pushEvent", {
          type: EVENT_TYPE.MOVE_UNITS,
          payload: { unitIds, target },
        });
      }
    },
  },
};
