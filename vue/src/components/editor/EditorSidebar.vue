<template>
  <div
    class="editor-sidebar"
    :style="style"
    @mousedown.stop
    @wheel.stop
    @contextmenu.stop
  >
    <div class="editor-sidebar__section">
      <div class="editor-sidebar__title">Карта</div>
      <input
        class="editor-sidebar__input"
        :value="scenarioName"
        maxlength="60"
        placeholder="Название карты"
        @input="rename($event.target.value)"
      />
      <div class="editor-sidebar__info">
        {{ tiles }} × {{ tiles }} секций · зданий {{ counts.buildings }} ·
        юнитов {{ counts.units }} · объектов {{ counts.resources }}
      </div>
    </div>

    <div class="editor-sidebar__section">
      <div class="editor-sidebar__title">Нации и стартовые ресурсы</div>
      <div class="editor-sidebar__section">
        <div class="editor-sidebar__title">Условие победы</div>

        <label class="editor-sidebar__field">
          <span class="editor-sidebar__resource-label"> Режим завершения </span>

          <select
            class="editor-sidebar__input"
            :value="victoryCondition.type"
            @change="setVictoryType($event.target.value)"
          >
            <option value="elimination">Уничтожение всех персонажей</option>
            <option value="annihilation">
              Уничтожение персонажей и зданий
            </option>
            <option value="economy">Накопление золота</option>
          </select>
        </label>

        <label
          v-if="victoryCondition.type === 'economy'"
          class="editor-sidebar__field"
        >
          <span class="editor-sidebar__resource-label">
            Необходимое количество золота
          </span>

          <input
            class="editor-sidebar__number"
            type="number"
            min="1"
            step="100"
            :value="victoryCondition.targetGold"
            @input="setTargetGold($event.target.value)"
          />
        </label>
      </div>
      <div
        v-for="group in groups"
        :key="group.id"
        class="editor-sidebar__group"
      >
        <div class="editor-sidebar__group-head">
          <input
            class="editor-sidebar__color"
            type="color"
            :value="group.color"
            @input="setColor(group.id, $event.target.value)"
          />
          <input
            class="editor-sidebar__input editor-sidebar__input--label"
            :value="group.label"
            maxlength="24"
            @input="setLabel(group.id, $event.target.value)"
          />
        </div>

        <div class="editor-sidebar__resources">
          <label
            v-for="kind in RESOURCE_KINDS"
            :key="kind.id"
            class="editor-sidebar__resource"
          >
            <span class="editor-sidebar__resource-label">{{ kind.label }}</span>
            <input
              class="editor-sidebar__number"
              type="number"
              min="0"
              step="10"
              :value="group.resources?.[kind.id] ?? 0"
              @input="setResource(group.id, kind.id, $event.target.value)"
            />
          </label>
        </div>

        <div
          class="editor-sidebar__capacity"
          :class="{ 'editor-sidebar__capacity--over': isOver(group) }"
        >
          Склады: {{ capacityOf(group).storages }} · вместимость
          {{ capacityOf(group).capacity }} · задано {{ groupTotal(group) }}
          <span v-if="isOver(group)">
            · излишек не влезет и будет отброшен</span
          >
        </div>
      </div>
    </div>

    <div class="editor-sidebar__actions">
      <button
        class="editor-sidebar__button editor-sidebar__button--primary"
        @click="emit('play')"
      >
        Играть
      </button>
      <button class="editor-sidebar__button" @click="save">Сохранить</button>
      <button class="editor-sidebar__button" @click="newMap">
        Новая карта
      </button>
      <button class="editor-sidebar__button" @click="emit('exit')">
        В меню
      </button>
    </div>

    <div v-if="message" class="editor-sidebar__message">{{ message }}</div>

    <div v-if="saved.length" class="editor-sidebar__section">
      <div class="editor-sidebar__title">Сохранённые карты</div>
      <div v-for="item in saved" :key="item.id" class="editor-sidebar__saved">
        <span class="editor-sidebar__saved-name">{{ item.name }}</span>
        <button class="editor-sidebar__link" @click="open(item.id)">
          Открыть
        </button>
        <button
          class="editor-sidebar__link editor-sidebar__link--danger"
          @click="remove(item.id)"
        >
          Удалить
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useStore } from "vuex";
import { RESOURCE_KINDS, Z_INDEX } from "@/config/game";

const store = useStore();
const emit = defineEmits(["play", "exit"]);
const style = { zIndex: Z_INDEX.BUILD_PANEL };

const scenario = computed(() => store.state.editor.scenario);
const scenarioName = computed(() => scenario.value?.name ?? "");
const tiles = computed(() => scenario.value?.tiles ?? 0);
const groups = computed(() => store.getters["map/getGroups"]);
const saved = computed(() => store.state.editor.saved);
const message = computed(() => store.state.editor.message);

// Сколько объектов уже стоит на карте
const counts = computed(() => ({
  buildings: store.state.map.buildings.length,
  units: store.state.map.units.length,
  resources: store.state.map.resources.length,
}));

const capacityOf = (group) =>
  store.getters["map/getGroupStorageInfo"](group.id);

const groupTotal = (group) =>
  RESOURCE_KINDS.reduce(
    (sum, kind) => sum + (Number(group.resources?.[kind.id]) || 0),
    0,
  );

// Стартовые ресурсы лежат в складах: излишек при запуске отбрасывается
const isOver = (group) => groupTotal(group) > capacityOf(group).capacity;

const rename = (value) => store.dispatch("editor/setScenarioName", value);

const setColor = (id, value) =>
  store.dispatch("editor/updateGroup", { id, field: "color", value });

const setLabel = (id, value) =>
  store.dispatch("editor/updateGroup", { id, field: "label", value });

const setResource = (id, kind, value) =>
  store.dispatch("editor/updateGroupResource", { id, kind, value });

const save = () => store.dispatch("editor/saveScenario");

const victoryCondition = computed(
  () =>
    scenario.value?.victoryCondition ?? {
      type: "annihilation",
      targetGold: 1000,
    },
);

const setVictoryType = (type) => {
  store.dispatch("editor/setVictoryCondition", {
    ...victoryCondition.value,
    type,
  });
};

const setTargetGold = (value) => {
  store.dispatch("editor/setVictoryCondition", {
    ...victoryCondition.value,
    targetGold: Math.max(1, Math.round(Number(value) || 1)),
  });
};

// Новая карта: снова показываем стартовый диалог
const newMap = () => store.commit("editor/SET_SCENARIO", null);

const open = (id) => store.dispatch("editor/openSaved", id);

const remove = (id) => store.dispatch("editor/removeSaved", id);
</script>

<style scoped lang="scss">
.editor-sidebar {
  position: absolute;
  top: 92px;
  right: 16px;
  width: clamp(240px, 17vw, 330px);
  max-height: calc(100vh - 130px);
  overflow-x: hidden;
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: rgba(15, 15, 15, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  color: #e8e8e8;
  font-family:
    -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.4);

  &__section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-bottom: 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);

    &:last-of-type {
      border-bottom: none;
    }
  }

  &__title {
    font-size: 12px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: #9fc4e8;
  }

  &__info {
    font-size: 11px;
    color: #9a9a9a;
    line-height: 1.5;
  }

  &__input {
    min-width: 0;
    padding: 8px 10px;
    background: #161616;
    border: 1px solid #4a4a4a;
    border-radius: 6px;
    color: #fff;
    font-size: 13px;
    outline: none;

    &:focus {
      border-color: #6b9bc8;
    }

    &--label {
      flex: 1;
    }
  }

  &__group {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    background: rgba(255, 255, 255, 0.03);
    border-radius: 8px;
  }

  &__group-head {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  &__color {
    width: 34px;
    height: 30px;
    padding: 0;
    background: #161616;
    border: 1px solid #4a4a4a;
    border-radius: 6px;
    cursor: pointer;
  }

  &__resources {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  &__resource {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  &__resource-label {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    color: #b0b0b0;
  }

  &__number {
    width: 84px;
    min-width: 0;
    padding: 5px 7px;
    background: #161616;
    border: 1px solid #4a4a4a;
    border-radius: 6px;
    color: #fff;
    font-size: 12px;
    text-align: right;
    outline: none;

    &:focus {
      border-color: #6b9bc8;
    }
  }

  &__capacity {
    font-size: 11px;
    color: #8a8a8a;
    line-height: 1.4;

    &--over {
      color: #e2a04a;
    }
  }

  &__actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }

  &__button {
    padding: 9px 10px;
    background: #252525;
    border: 1px solid #555;
    border-radius: 7px;
    color: #e8e8e8;
    font-size: 13px;
    cursor: pointer;

    &:hover {
      background: #414141;
    }

    &--primary {
      background: #315779;
      border-color: #6b9bc8;

      &:hover {
        background: #3d719e;
      }
    }
  }

  &__message {
    font-size: 12px;
    color: #8fd18f;
  }

  &__saved {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
  }

  &__saved-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &__link {
    padding: 4px 8px;
    background: #1f1f1f;
    border: 1px solid #4a4a4a;
    border-radius: 6px;
    color: #cfd8e3;
    font-size: 11px;
    cursor: pointer;

    &--danger {
      color: #e0a0a0;
      border-color: #7a4a4a;
    }
  }
  &__field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
}
</style>
