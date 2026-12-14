import { RESOURCE_KINDS } from "@/config/game";

export default {
  namespaced: true,

  state: () => ({
    // Статистика по каждой нации
    nations: {},
    // Начало сеанса
    sessionStartedAt: null,
    // Конец сеанса
    sessionEndedAt: null,
  }),

  getters: {
    getNationStats: (state) => (groupId) => {
      return state.nations[groupId] || {
        groupId,
        resourcesCollected: RESOURCE_KINDS.reduce((acc, kind) => {
          acc[kind.id] = 0;
          return acc;
        }, {}),
        unitsDestroyed: 0,
        buildingsDestroyed: 0,
        unitsLost: 0,
        buildingsLost: 0,
      };
    },

    getAllNationsStats: (state) => {
      return Object.values(state.nations);
    },

    getSessionDuration: (state) => {
      if (!state.sessionStartedAt) return 0;
      const end = state.sessionEndedAt || Date.now();
      return Math.floor((end - state.sessionStartedAt) / 1000);
    },
  },

  mutations: {
    // Инициализация статистики для нации
    INIT_NATION_STATS: (state, groupId) => {
      if (!state.nations[groupId]) {
        state.nations[groupId] = {
          groupId,
          resourcesCollected: RESOURCE_KINDS.reduce((acc, kind) => {
            acc[kind.id] = 0;
            return acc;
          }, {}),
          unitsDestroyed: 0,
          buildingsDestroyed: 0,
          unitsLost: 0,
          buildingsLost: 0,
        };
      }
    },

    // Сброс всей статистики
    RESET_STATS: (state) => {
      state.nations = {};
      state.sessionStartedAt = null;
      state.sessionEndedAt = null;
    },

    // Начало сеанса
    START_SESSION: (state) => {
      state.sessionStartedAt = Date.now();
      state.sessionEndedAt = null;
    },

    // Конец сеанса
    END_SESSION: (state) => {
      state.sessionEndedAt = Date.now();
    },

    // Сбор ресурса
    RESOURCE_COLLECTED: (state, { groupId, kind, amount }) => {
      if (!state.nations[groupId]) return;
      state.nations[groupId].resourcesCollected[kind] = 
        (state.nations[groupId].resourcesCollected[kind] || 0) + amount;
    },

    // Уничтожение юнита (кто уничтожил)
    UNIT_DESTROYED: (state, { groupId }) => {
      if (!state.nations[groupId]) return;
      state.nations[groupId].unitsDestroyed += 1;
    },

    // Уничтожение здания (кто уничтожил)
    BUILDING_DESTROYED: (state, { groupId }) => {
      if (!state.nations[groupId]) return;
      state.nations[groupId].buildingsDestroyed += 1;
    },

    // Потеря юнита (своя нация потеряла)
    UNIT_LOST: (state, { groupId }) => {
      if (!state.nations[groupId]) return;
      state.nations[groupId].unitsLost += 1;
    },

    // Потеря здания (своя нация потеряла)
    BUILDING_LOST: (state, { groupId }) => {
      if (!state.nations[groupId]) return;
      state.nations[groupId].buildingsLost += 1;
    },
  },

  actions: {
    // Инициализация статистики при загрузке сценария
    initStats: ({ commit, rootState }) => {
      commit('RESET_STATS');
      commit('START_SESSION');
      
      // Инициализируем статистику для всех наций
      rootState.map.groups.forEach(group => {
        commit('INIT_NATION_STATS', group.id);
      });
    },

    // Запись сбора ресурса
    recordResourceCollection: ({ commit }, { groupId, kind, amount }) => {
      commit('RESOURCE_COLLECTED', { groupId, kind, amount });
    },

    // Запись уничтожения юнита
    recordUnitDestroyed: ({ commit }, { attackerGroupId, victimGroupId }) => {
      if (attackerGroupId) {
        commit('UNIT_DESTROYED', { groupId: attackerGroupId });
      }
      if (victimGroupId) {
        commit('UNIT_LOST', { groupId: victimGroupId });
      }
    },

    // Запись уничтожения здания
    recordBuildingDestroyed: ({ commit }, { attackerGroupId, victimGroupId }) => {
      if (attackerGroupId) {
        commit('BUILDING_DESTROYED', { groupId: attackerGroupId });
      }
      if (victimGroupId) {
        commit('BUILDING_LOST', { groupId: victimGroupId });
      }
    },

    // Завершение сеанса
    endSession: ({ commit }) => {
      commit('END_SESSION');
    },
  },
};