<template>
  <div
    class="editor-palette"
    :style="style"
    @mousedown.stop
    @wheel.stop
    @contextmenu.stop
  >
    <div class="editor-palette__section">
      <div class="editor-palette__title">Местность</div>
      <div class="editor-palette__row">
        <button
          v-for="item in TERRAIN_OPTIONS"
          :key="item.type"
          class="editor-palette__chip"
          :class="{ 'editor-palette__chip--active': isTerrain(item.type) }"
          :style="{ background: item.color }"
          @click="pickTerrain(item.type)"
        >
          {{ item.label }}
        </button>
      </div>
    </div>

    <div class="editor-palette__section">
      <div class="editor-palette__title">Нация</div>
      <div class="editor-palette__row">
        <button
          v-for="group in groups"
          :key="group.id"
          class="editor-palette__faction"
          :class="{ 'editor-palette__faction--active': group.id === faction }"
          :style="{ background: group.color }"
          :title="group.label"
          @click="pickFaction(group.id)"
        ></button>
      </div>
    </div>

    <div class="editor-palette__section">
      <div class="editor-palette__title">Юниты</div>
      <button
        v-for="unit in units"
        :key="unit.type"
        class="editor-palette__item"
        :class="{ 'editor-palette__item--active': isUnit(unit.type) }"
        @click="pickUnit(unit.type)"
      >
        {{ unit.label }}
      </button>

      <div class="editor-palette__row editor-palette__row--gap">
        <button
          v-for="movement in MOVEMENT_OPTIONS"
          :key="movement.value"
          class="editor-palette__chip"
          :class="{
            'editor-palette__chip--active':
              tool === 'unit' && unitMovement === movement.value,
          }"
          @click="pickUnitMovement(movement.value)"
        >
          {{ movement.label }}
        </button>
      </div>
    </div>

    <div class="editor-palette__section">
      <div class="editor-palette__title">Здания</div>
      <button
        v-for="building in buildings"
        :key="building.type"
        class="editor-palette__item"
        :class="{ 'editor-palette__item--active': isBuilding(building.type) }"
        @click="pickBuilding(building.type)"
      >
        {{ building.label }}
        <span class="editor-palette__size">
          {{ building.width ?? building.size }}x{{
            building.height ?? building.size
          }}
        </span>
      </button>

      <div
        v-if="tool === 'building' && buildingType === 'ship'"
        class="editor-palette__row editor-palette__row--gap"
      >
        <button
          class="editor-palette__chip"
          :class="{
            'editor-palette__chip--active': buildingOrientation === 'vertical',
          }"
          @click="setOrientation('vertical')"
        >
          1×2
        </button>
        <button
          class="editor-palette__chip"
          :class="{
            'editor-palette__chip--active':
              buildingOrientation === 'horizontal',
          }"
          @click="setOrientation('horizontal')"
        >
          2×1
        </button>
      </div>
    </div>

    <div class="editor-palette__section">
      <div class="editor-palette__title">Объекты ресурсов</div>
      <button
        v-for="resource in resources"
        :key="resource.type"
        class="editor-palette__item"
        :class="{ 'editor-palette__item--active': isResource(resource.type) }"
        @click="pickResource(resource.type)"
      >
        {{ resource.label }}
      </button>
    </div>

    <button
      class="editor-palette__item editor-palette__item--erase"
      :class="{ 'editor-palette__item--active': tool === 'erase' }"
      @click="setTool('erase')"
    >
      Ластик
    </button>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useStore } from "vuex";
import {
  BUILDING_TYPES,
  MARKET_DEFINITION,
  MOVEMENT_TYPES,
  RESOURCE_TYPES,
  TERRAIN_COLORS,
  TERRAIN_TYPES,
  UNIT_TYPES,
  Z_INDEX,
} from "@/config/game";

const store = useStore();
const style = { zIndex: Z_INDEX.BUILD_PANEL };

const TERRAIN_OPTIONS = [
  { type: TERRAIN_TYPES.LAND, label: "Суша", color: TERRAIN_COLORS.land },
  { type: TERRAIN_TYPES.WATER, label: "Вода", color: TERRAIN_COLORS.water },
];

const MOVEMENT_OPTIONS = [
  { value: MOVEMENT_TYPES.LAND, label: "По суше" },
  { value: MOVEMENT_TYPES.WATER, label: "По воде" },
];

const units = Object.values(UNIT_TYPES);
const buildings = BUILDING_TYPES;
const resources = [...RESOURCE_TYPES, MARKET_DEFINITION];

const tool = computed(() => store.state.editor.tool);
const terrainType = computed(() => store.state.editor.terrainType);
const faction = computed(() => store.state.editor.faction);
const groups = computed(() => store.getters["map/getGroups"]);
const unitMovement = computed(() => store.state.editor.unitMovement);
const buildingType = computed(() => store.state.editor.buildingType);
const buildingOrientation = computed(
  () => store.state.editor.buildingOrientation,
);

const setTool = (value) => store.commit("editor/SET_TOOL", value);

const isTerrain = (type) =>
  tool.value === "terrain" && terrainType.value === type;
const isUnit = (type) =>
  tool.value === "unit" && store.state.editor.unitType === type;
const isBuilding = (type) =>
  tool.value === "building" && buildingType.value === type;
const isResource = (type) =>
  tool.value === "resource" && store.state.editor.resourceType === type;

const pickTerrain = (type) => {
  store.commit("editor/SET_TERRAIN_TYPE", type);
  setTool("terrain");
};

const pickFaction = (id) => store.commit("editor/SET_FACTION", id);

const pickUnit = (type) => {
  store.commit("editor/SET_UNIT_TYPE", type);
  setTool("unit");
};

const pickUnitMovement = (movement) => {
  store.commit("editor/SET_UNIT_MOVEMENT", movement);
  setTool("unit");
};

const pickBuilding = (type) => {
  store.commit("editor/SET_BUILDING_TYPE", type);
  setTool("building");
};

const pickResource = (type) => {
  store.commit("editor/SET_RESOURCE_TYPE", type);
  setTool("resource");
};

const setOrientation = (orientation) =>
  store.commit("editor/SET_BUILDING_ORIENTATION", orientation);
</script>

<style scoped lang="scss">
.editor-palette {
  position: absolute;
  top: 92px;
  left: 16px;
  width: clamp(196px, 13vw, 260px);
  max-height: calc(100vh - 130px);
  overflow-y: auto;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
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
    gap: 6px;
    padding-bottom: 8px;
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

  &__row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__row--gap {
    margin-top: 4px;
  }

  &__chip {
    flex: 1;
    padding: 6px 8px;
    background: #262626;
    border: 1px solid #4a4a4a;
    border-radius: 6px;
    color: #e8e8e8;
    font-size: 12px;
    cursor: pointer;

    &--active {
      border-color: #6b9bc8;
      box-shadow: inset 0 0 0 1px #6b9bc8;
    }
  }

  &__faction {
    width: 30px;
    height: 24px;
    border: 1px solid #1a1a1a;
    border-radius: 6px;
    cursor: pointer;

    &--active {
      box-shadow: 0 0 0 2px #6b9bc8;
    }
  }

  &__item {
    position: relative;
    padding: 8px 10px;
    text-align: left;
    background: #1f1f1f;
    border: 1px solid #4a4a4a;
    border-radius: 6px;
    color: #e8e8e8;
    font-size: 13px;
    cursor: pointer;

    &:hover {
      background: #313131;
    }

    &--active {
      background: #315779;
      border-color: #6b9bc8;
    }

    &--erase {
      margin-top: 6px;
      border-color: #7a4a4a;

      &.editor-palette__item--active {
        background: #6b3232;
        border-color: #c07a7a;
      }
    }
  }

  &__size {
    position: absolute;
    right: 8px;
    top: 50%;
    transform: translateY(-50%);
    font-size: 11px;
    color: #9a9a9a;
  }
}
</style>

