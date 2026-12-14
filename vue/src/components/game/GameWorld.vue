<template>
  <div class="game-world" :style="worldStyle">
    <div class="game-world__outer-ground"></div>
    <div class="game-world__ground" :style="groundStyle"></div>

    <TerrainLayer />
    <FogOfWarLayer v-if="!isEditor" />

    <template v-for="route in unitRoutes" :key="'p' + route.id">
      <div
        v-for="(segment, index) in route.segments"
        :key="'p' + route.id + '-' + index"
        class="game-world__path-line"
        :style="segment"
      ></div>
    </template>

    <div
      v-if="ghost"
      class="game-world__ghost"
      :class="{ 'game-world__ghost--invalid': !ghost.valid }"
      :style="ghostStyle"
    ></div>

    <template v-for="item in drawables" :key="item.id">
      <component :is="DRAWABLES[item.kind]" v-bind="item.props" />
    </template>
  </div>

  <Teleport to="body">
    <!-- Скрываем экран результата, когда открыта статистика,
         чтобы не было двойного затемнения и наложения -->
    <div v-if="isGameOver && !showStats" class="game-result-overlay">
      <div class="game-result-overlay__panel">
        <h2 v-if="!isDraw">Победила нация: {{ winnerNation }}</h2>
        <h2 v-else>Ничья!</h2>

        <p>Матч завершён</p>

        <div class="game-result-overlay__buttons">
          <button
            class="game-result-overlay__button game-result-overlay__button--stats"
            @click="openStats"
          >
            Статистика
          </button>

          <button
            class="game-result-overlay__button"
            @click="emit('back-to-menu')"
          >
            В меню сценариев
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed } from "vue";
import { useStore } from "vuex";
import UnitItem from "./UnitItem.vue";
import BuildingItem from "./BuildingItem.vue";
import ResourceItem from "./ResourceItem.vue";
import MarketItem from "./MarketItem.vue";
import {
  GRID_STEP,
  ISO_ROTATION_DEG,
  ISO_SCALE_Y,
  Z_INDEX,
} from "@/config/game";
import { useWorldSize } from "@/utils/worldConfig";
import TerrainLayer from "./terrain/TerrainLayer.vue";
import FogOfWarLayer from "./FogOfWar.vue";

const props = defineProps({
  preview: { type: Object, default: null },
});

const store = useStore();
const { mapSize } = useWorldSize();
const units = computed(() => store.state.map.units);
const buildings = computed(() => store.state.map.buildings);
const resources = computed(() => store.state.map.resources);
const markets = computed(() => store.state.map.markets);
const isEditor = computed(() => store.state.game.mode === "editor");

const activeFog = computed(() => {
  const groupId = String(store.state.game.buildGroup ?? "group1");

  return (
    store.state.map.fog?.[groupId] ?? {
      visible: {},
      explored: {},
      discoveredBuildings: {},
      discoveredResources: {},
      discoveredMarkets: {},
    }
  );
});

const isPositionVisible = (position) => {
  if (!position) return false;

  // В редакторе тумана нет: карта видна целиком
  if (isEditor.value) return true;

  const x = Math.round(position.x / GRID_STEP);
  const y = Math.round(position.y / GRID_STEP);

  return Boolean(activeFog.value.visible[`${x}:${y}`]);
};

const isOwnObject = (object) =>
  String(object.group) === String(store.state.game.buildGroup ?? "group1");

const isGameOver = computed(() => store.state.game.isGameOver);
const winnerGroup = computed(() => store.state.game.winnerGroup);
const winnerNation = computed(() => {
  if (!winnerGroup.value) return "";

  return store.getters["map/groupInfo"](winnerGroup.value)?.label ?? winnerGroup.value;
});
const isDraw = computed(() => store.state.game.isDraw);

// ← состояние панели статистики берём из store, чтобы синхронизироваться
// с кнопкой в верхнем баре и с <StatsScreen> в GameViewport.vue
const showStats = computed(() => store.state.game.showStats);

const emit = defineEmits(["back-to-menu"]);

const openStats = () => {
  store.commit("game/SET_SHOW_STATS", true);
};

const DRAWABLES = {
  resource: ResourceItem,
  market: MarketItem,
  building: BuildingItem,
  unit: UnitItem,
};

const depthOf = (object) => object.position.x + object.position.y;

const toDrawable = (kind, object) => ({
  id: object.id,
  kind,
  props: { [kind]: object },
  depth: depthOf(object),
});

const drawables = computed(() => {
  const visibleBuildings = [];
  const visibleResources = [];
  const visibleMarkets = [];

  for (const building of buildings.value) {
    if (isOwnObject(building) || isPositionVisible(building.position)) {
      visibleBuildings.push(building);
    }
  }

  for (const remembered of Object.values(
    activeFog.value.discoveredBuildings ?? {},
  )) {
    if (isOwnObject(remembered)) continue;
    if (isPositionVisible(remembered.position)) continue;

    visibleBuildings.push(remembered);
  }

  for (const resource of resources.value) {
    if (isPositionVisible(resource.position)) {
      visibleResources.push(resource);
    }
  }

  for (const remembered of Object.values(
    activeFog.value.discoveredResources ?? {},
  )) {
    if (isPositionVisible(remembered.position)) continue;

    visibleResources.push(remembered);
  }

  for (const market of markets.value) {
    if (isPositionVisible(market.position)) visibleMarkets.push(market);
  }

  for (const remembered of Object.values(
    activeFog.value.discoveredMarkets ?? {},
  )) {
    if (isPositionVisible(remembered.position)) continue;

    visibleMarkets.push(remembered);
  }

  const visibleUnits = units.value.filter(
    (unit) => isOwnObject(unit) || isPositionVisible(unit.position),
  );

  return [
    ...visibleResources.map((item) => toDrawable("resource", item)),
    ...visibleMarkets.map((item) => toDrawable("market", item)),
    ...visibleBuildings.map((item) => toDrawable("building", item)),
    ...visibleUnits.map((item) => toDrawable("unit", item)),
  ].sort((a, b) => a.depth - b.depth);
});

const unitRoutes = computed(() => {
  const getPathSegments = store.getters["map/getPathSegments"];

  return units.value
    .filter(
      (unit) =>
        (isOwnObject(unit) || isPositionVisible(unit.position)) &&
        (unit.target || (unit.path && unit.path.length > 0)),
    )
    .map((unit) => ({ id: unit.id, segments: getPathSegments(unit) }))
    .filter((route) => route.segments.length > 0);
});

const worldStyle = computed(() => {
  const { viewport, camera } = store.state.game;
  const cx = viewport.width / 2;
  const cy = viewport.height / 2;
  return {
    transform:
      `translate(${cx}px, ${cy}px) ` +
      `scale(${camera.zoom}) ` +
      `scale(1, ${ISO_SCALE_Y}) ` +
      `rotate(${ISO_ROTATION_DEG}deg) ` +
      `translate(${-camera.x}px, ${-camera.y}px)`,
  };
});

const groundStyle = computed(() => ({
  left: `${-mapSize.value / 2}px`,
  top: `${-mapSize.value / 2}px`,
  width: `${mapSize.value}px`,
  height: `${mapSize.value}px`,
  backgroundSize: `${GRID_STEP}px ${GRID_STEP}px`,
}));

const ghost = computed(() => {
  if (props.preview) return props.preview;

  const type = store.state.game.buildType;
  if (!type) return null;

  const horizontal =
    type.type === "ship" && store.state.game.buildOrientation === "horizontal";

  const orientedType = horizontal
    ? { ...type, width: type.height, height: type.width }
    : type;

  return store.getters["map/getGhost"](
    store.getters["game/getCursorWorld"],
    orientedType,
    store.state.game.buildGroup,
  );
});

const ghostStyle = computed(() => {
  const g = ghost.value;
  if (!g) return {};

  return {
    left: `${g.x - g.width / 2}px`,
    top: `${g.y - g.height / 2}px`,
    width: `${g.width}px`,
    height: `${g.height}px`,
    zIndex: Z_INDEX.GHOST,
  };
});
</script>

<style scoped lang="scss">
.game-world {
  position: absolute;
  left: 0;
  top: 0;
  width: 0;
  height: 0;
  transform-origin: 0 0;
  will-change: transform;

  &__outer-ground {
    position: absolute;
    left: -20000px;
    top: -20000px;
    width: 40000px;
    height: 40000px;
    background: #c0c0c0;
    pointer-events: none;
  }

  &__ground {
    position: absolute;
    background-color: #557747;
    background-image:
      radial-gradient(
        ellipse at 20% 30%,
        rgba(139, 160, 91, 0.28) 0%,
        transparent 38%
      ),
      radial-gradient(
        ellipse at 75% 65%,
        rgba(35, 83, 43, 0.25) 0%,
        transparent 42%
      ),
      radial-gradient(
        ellipse at 45% 85%,
        rgba(173, 157, 94, 0.16) 0%,
        transparent 35%
      ),
      repeating-radial-gradient(
        circle at 30% 40%,
        rgba(255, 255, 255, 0.025) 0px,
        rgba(255, 255, 255, 0.025) 2px,
        transparent 3px,
        transparent 7px
      );
    border: 1px solid rgba(0, 0, 0, 0.6);
    box-sizing: border-box;
    pointer-events: none;
  }

  &__path-line {
    position: absolute;
    height: 0;
    border-top: 2px dashed rgba(255, 220, 80, 0.65);
    pointer-events: none;
  }

  &__ghost {
    position: absolute;
    background: rgba(110, 220, 130, 0.35);
    border: 2px solid rgba(80, 200, 100, 0.9);
    box-sizing: border-box;
    pointer-events: none;

    &--invalid {
      background: rgba(230, 90, 90, 0.35);
      border-color: rgba(220, 70, 70, 0.9);
    }
  }
}

.game-result-overlay {
  position: fixed;
  inset: 0;
  z-index: 10000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.7);

  &__panel {
    background: #2a2a2a;
    border: 2px solid #555;
    border-radius: 12px;
    padding: 32px 48px;
    text-align: center;
    color: #fff;

    h2 {
      margin: 0 0 16px;
      font-size: 28px;
    }

    p {
      margin: 0 0 24px;
      color: #aaa;
    }
  }

  &__buttons {
    display: flex;
    gap: 12px;
    justify-content: center;
    flex-wrap: wrap;
  }

  &__button {
    padding: 12px 24px;
    background: #315779;
    border: 1px solid #6b9bc8;
    border-radius: 7px;
    color: #fff;
    font-size: 16px;
    cursor: pointer;

    &:hover {
      background: #3d719e;
    }

    // ← кнопка статистики: тёплый золотистый акцент, чтобы отличалась
    &--stats {
      background: #5c4a1e;
      border-color: #b8923f;

      &:hover {
        background: #6f5925;
      }
    }
  }
}
</style>