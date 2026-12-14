const SAVE_SLOTS_COUNT = 3;
const SAVE_KEY_PREFIX = 'vue-rts-save-slot-';

const serializeGameState = (rootState) => {
  return {
    game: {
      camera: { ...rootState.game.camera },
      isPaused: rootState.game.isPaused,
      frame: { ...rootState.game.frame },
      mode: rootState.game.mode,
      victoryCondition: { ...rootState.game.victoryCondition },
      buildGroup: rootState.game.buildGroup,
      isGameOver: false,
      winnerGroup: null,
      isDraw: false,
    },
    map: {
      units: rootState.map.units.map(u => ({
        id: u.id,
        position: { ...u.position },
        direction: u.direction,
        target: u.target ? { ...u.target } : null,
        path: u.path ? u.path.map(p => ({ ...p })) : [],
        pathIndex: u.pathIndex,
        targetQueue: u.targetQueue ? u.targetQueue.map(p => ({ ...p })) : [],
        attackTarget: u.attackTarget ? { ...u.attackTarget } : null,
        attackSlot: u.attackSlot,
        attackTimer: u.attackTimer,
        marketTarget: u.marketTarget ? { ...u.marketTarget } : null,
        marketSlot: u.marketSlot,
        gatherTarget: u.gatherTarget ? { ...u.gatherTarget } : null,
        gatherSlot: u.gatherSlot,
        gatherTimer: u.gatherTimer,
        gatherDepotId: u.gatherDepotId,
        gatherDepotSlot: u.gatherDepotSlot,
        carryKind: u.carryKind,
        carryAmount: u.carryAmount,
        forceDeliver: u.forceDeliver,
        repathTimer: u.repathTimer,
        pathPending: u.pathPending,
        moveTimer: u.moveTimer,
        waypointIndex: u.waypointIndex,
        waypointDistance: u.waypointDistance,
        stuckCount: u.stuckCount,
        group: u.group,
        movementType: u.movementType,
        hp: u.hp,
        maxHp: u.maxHp,
        damagedAt: u.damagedAt,
        label: u.label,
        type: u.type,
        strength: u.strength,
        speed: u.speed,
        attackSpeed: u.attackSpeed,
        gatherer: u.gatherer,
        gatherRate: u.gatherRate,
        carryCapacity: u.carryCapacity,
        screen: { x: 0, y: 0 },
      })),
      buildings: rootState.map.buildings.map(b => ({
        id: b.id,
        type: b.type,
        position: { ...b.position },
        group: b.group,
        size: b.size,
        width: b.width,
        height: b.height,
        hp: b.hp,
        maxHp: b.maxHp,
        damagedAt: b.damagedAt,
        storage: b.storage,
        capacity: b.capacity,
        stock: b.stock ? { ...b.stock } : undefined,
        screen: { x: 0, y: 0 },
      })),
      resources: rootState.map.resources.map(r => ({
        id: r.id,
        type: r.type,
        label: r.label,
        yields: r.yields,
        position: { ...r.position },
        size: r.size,
        width: r.width,
        height: r.height,
        amount: r.amount,
        maxAmount: r.maxAmount,
      })),
      markets: rootState.map.markets.map(m => ({
        id: m.id,
        type: m.type,
        label: m.label,
        position: { ...m.position },
        size: m.size,
        width: m.width,
        height: m.height,
      })),
      groups: rootState.map.groups.map(g => ({ ...g })),
      relations: JSON.parse(JSON.stringify(rootState.map.relations)),
      activeGroups: [...rootState.map.activeGroups],
      fog: rootState.map.fog ? JSON.parse(JSON.stringify(rootState.map.fog)) : {},
      nextIds: {
        nextUnitId: rootState.map.units.reduce((max, u) => Math.max(max, u.id), 0) + 1,
        nextBuildingId: rootState.map.buildings.reduce((max, b) => {
          const numId = parseInt(String(b.id).replace('b', ''), 10);
          return Math.max(max, isNaN(numId) ? 0 : numId);
        }, 0) + 1,
        nextResourceId: rootState.map.resources.reduce((max, r) => {
          const numId = parseInt(String(r.id).replace('r', ''), 10);
          return Math.max(max, isNaN(numId) ? 0 : numId);
        }, 0) + 1,
        nextMarketId: rootState.map.markets.reduce((max, m) => {
          const numId = parseInt(String(m.id).replace('m', ''), 10);
          return Math.max(max, isNaN(numId) ? 0 : numId);
        }, 0) + 1,
      },
    },
    savedAt: new Date().toISOString(),
    gameTime: rootState.game.frame.time,
  };
};

export default {
  namespaced: true,

  state: () => ({
    slots: Array(SAVE_SLOTS_COUNT).fill(null),
  }),

  getters: {
    getSlot: (state) => (slotIndex) => state.slots[slotIndex],
    getAllSlots: (state) => state.slots,
    isSlotEmpty: (state) => (slotIndex) => state.slots[slotIndex] === null,
  },

  mutations: {
    SET_SLOT: (state, { slotIndex, data }) => {
      state.slots[slotIndex] = data;
    },
    CLEAR_SLOT: (state, slotIndex) => {
      state.slots[slotIndex] = null;
    },
    LOAD_SLOTS_FROM_STORAGE: (state) => {
      for (let i = 0; i < SAVE_SLOTS_COUNT; i++) {
        const saved = localStorage.getItem(`${SAVE_KEY_PREFIX}${i}`);
        if (saved) {
          try {
            state.slots[i] = JSON.parse(saved);
          } catch (e) {
            console.error(`Failed to parse save slot ${i}:`, e);
            state.slots[i] = null;
          }
        }
      }
    },
  },

  actions: {
    initSlots: ({ commit }) => {
      commit('LOAD_SLOTS_FROM_STORAGE');
    },

    saveGame: ({ rootState, commit }, slotIndex) => {
      if (slotIndex < 0 || slotIndex >= SAVE_SLOTS_COUNT) {
        console.error('Invalid slot index:', slotIndex);
        return false;
      }

      try {
        const saveData = serializeGameState(rootState);
        localStorage.setItem(`${SAVE_KEY_PREFIX}${slotIndex}`, JSON.stringify(saveData));
        commit('SET_SLOT', { slotIndex, data: saveData });
        console.log(`Игра сохранена в слот ${slotIndex + 1}`);
        return true;
      } catch (e) {
        console.error('Ошибка сохранения:', e);
        return false;
      }
    },

    loadGame: ({ state, commit, rootState }, slotIndex) => {
      if (slotIndex < 0 || slotIndex >= SAVE_SLOTS_COUNT) {
        console.error('Invalid slot index:', slotIndex);
        return false;
      }

      const saveData = state.slots[slotIndex];
      if (!saveData) {
        console.log('Слот пуст');
        return false;
      }

      try {
        // 1. Сброс
        commit('game/RESET_FOR_SCENARIO', null, { root: true });
        commit('map/CLEAR_MAP', null, { root: true });

        // 2. Камера
        commit('game/SET_CAMERA', saveData.game.camera, { root: true });

        // 3. Режим и условия победы
        commit('game/SET_MODE', saveData.game.mode, { root: true });
        commit('game/SET_VICTORY_CONDITION', saveData.game.victoryCondition, { root: true });

        // 4. Фракции и отношения
        commit('map/SET_GROUPS', saveData.map.groups, { root: true });
        commit('map/SET_RELATIONS', saveData.map.relations, { root: true });
        commit('map/SET_ACTIVE_GROUPS', saveData.map.activeGroups, { root: true });

        // 5. Объекты (прямая загрузка)
        saveData.map.units.forEach(u => commit('map/LOAD_UNIT', u, { root: true }));
        saveData.map.buildings.forEach(b => commit('map/LOAD_BUILDING', b, { root: true }));
        saveData.map.resources.forEach(r => commit('map/LOAD_RESOURCE', r, { root: true }));
        saveData.map.markets.forEach(m => commit('map/LOAD_MARKET', m, { root: true }));

        // 6. Туман
        commit('map/SET_FOG', saveData.map.fog, { root: true });

        // 7. Счётчики ID
        commit('map/SET_NEXT_IDS', saveData.map.nextIds, { root: true });

        // 8. Сброс экранов
        rootState.map.units.forEach(u => { u.screen = { x: 0, y: 0 }; });
        rootState.map.buildings.forEach(b => { b.screen = { x: 0, y: 0 }; });

        // 9. Снимаем паузу и сбрасываем результат
        commit('game/SET_PAUSED', false, { root: true });
        commit('game/SET_GAME_RESULT', {
          isGameOver: false,
          winnerGroup: null,
          isDraw: false,
        }, { root: true });

        console.log(`Игра загружена из слота ${slotIndex + 1}`);
        return true;
      } catch (e) {
        console.error('Ошибка загрузки:', e);
        return false;
      }
    },

    deleteSave: ({ commit }, slotIndex) => {
      localStorage.removeItem(`${SAVE_KEY_PREFIX}${slotIndex}`);
      commit('CLEAR_SLOT', slotIndex);
    },
  },
};