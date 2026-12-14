<template>
  <Teleport to="body">
    <div v-if="visible" class="stats-screen" @click.self="$emit('close')">
      <div class="stats-screen__panel">
        <h2 class="stats-screen__title">Статистика сеанса</h2>

        <div class="stats-screen__duration">
          Длительность: {{ formatDuration(duration) }}
        </div>

        <div class="stats-screen__nations">
          <div
            v-for="nation in nations"
            :key="nation.groupId"
            class="stats-screen__nation"
            :style="{ borderColor: getNationColor(nation.groupId) }"
          >
            <h3 :style="{ color: getNationColor(nation.groupId) }">
              {{ getNationName(nation.groupId) }}
            </h3>

            <div class="stats-screen__section">
              <h4>Собрано ресурсов:</h4>
              <ul>
                <li v-for="(amount, kind) in nation.resourcesCollected" :key="kind">
                  {{ getResourceName(kind) }}: {{ amount }}
                </li>
              </ul>
            </div>

            <div class="stats-screen__section">
              <h4>Уничтожено:</h4>
              <ul>
                <li>Юнитов: {{ nation.unitsDestroyed }}</li>
                <li>Зданий: {{ nation.buildingsDestroyed }}</li>
              </ul>
            </div>

            <div class="stats-screen__section">
              <h4>Потеряно:</h4>
              <ul>
                <li>Юнитов: {{ nation.unitsLost }}</li>
                <li>Зданий: {{ nation.buildingsLost }}</li>
              </ul>
            </div>
          </div>
        </div>

        <div class="stats-screen__buttons">
          <button
            class="stats-screen__button stats-screen__button--close"
            @click="$emit('close')"
          >
            Закрыть
          </button>
          <button
            class="stats-screen__button stats-screen__button--menu"
            @click="$emit('back-to-menu')"
          >
            В меню сценариев
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue';
import { useStore } from 'vuex';
import { RESOURCE_KINDS } from '@/config/game';

const props = defineProps({
  visible: { type: Boolean, default: false },
});

defineEmits(['close', 'back-to-menu']);

const store = useStore();

// ← локальный реактивный «сейчас»
const now = ref(Date.now());
let timer = null;

const startTicking = () => {
  stopTicking();
  now.value = Date.now();
  timer = setInterval(() => {
    now.value = Date.now();
  }, 1000);
};

const stopTicking = () => {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
};

watch(
  () => props.visible,
  (visible) => {
    if (visible) startTicking();
    else stopTicking();
  },
  { immediate: true },
);

onBeforeUnmount(stopTicking);

const nations = computed(() =>
  store.getters['stats/getAllNationsStats'],
);

// ← используем now.value вместо Date.now()
const duration = computed(() => {
  const started = store.state.stats.sessionStartedAt;
  if (!started) return 0;

  const ended = store.state.stats.sessionEndedAt;
  const end = ended ?? now.value;

  return Math.max(0, Math.floor((end - started) / 1000));
});

const getNationName = (groupId) =>
  store.getters['map/groupInfo'](groupId)?.label || groupId;

const getNationColor = (groupId) =>
  store.getters['map/groupInfo'](groupId)?.color || '#fff';

const getResourceName = (kindId) => {
  const kind = RESOURCE_KINDS.find((k) => k.id === kindId);
  return kind?.label || kindId;
};

const formatDuration = (seconds) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  return h > 0
    ? `${h} ч ${m} мин ${s} сек`
    : `${m} мин ${s} сек`;
};
</script>

<style scoped lang="scss">
.stats-screen {
  position: fixed;
  inset: 0;
  z-index: 10003;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.85);

  &__panel {
    background: #1e1e1e;
    border: 2px solid #444;
    border-radius: 12px;
    padding: 32px;
    max-width: 900px;
    width: 90%;
    max-height: 90vh;
    overflow-y: auto;
    color: #fff;
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.6);
  }

  &__title {
    text-align: center;
    margin: 0 0 16px;
    font-size: 32px;
  }

  &__duration {
    text-align: center;
    font-size: 18px;
    color: #aaa;
    margin-bottom: 24px;
  }

  &__nations {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
    gap: 20px;
    margin-bottom: 24px;
  }

  &__nation {
    background: #2a2a2a;
    border: 2px solid;
    border-radius: 8px;
    padding: 16px;

    h3 {
      margin: 0 0 12px;
      font-size: 20px;
    }
  }

  &__section {
    margin-bottom: 12px;

    h4 {
      margin: 0 0 8px;
      font-size: 14px;
      color: #888;
      text-transform: uppercase;
    }

    ul {
      list-style: none;
      padding: 0;
      margin: 0;

      li {
        padding: 4px 0;
        font-size: 14px;
        color: #ccc;
      }
    }
  }

  &__buttons {
    display: flex;
    gap: 12px;
    justify-content: center;
  }

  &__button {
    padding: 12px 24px;
    border: none;
    border-radius: 7px;
    font-size: 16px;
    font-weight: 600;
    cursor: pointer;
    color: #fff;

    &--close {
      background: #444;

      &:hover {
        background: #555;
      }
    }

    &--menu {
      background: #315779;

      &:hover {
        background: #3d719e;
      }
    }
  }
}
</style>