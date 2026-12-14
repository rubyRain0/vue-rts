<template>
  <svg
    class="fog-of-war"
    :viewBox="`0 0 ${mapSize} ${mapSize}`"
    :style="style"
    xmlns="http://www.w3.org/2000/svg"
  >
    <rect
      v-for="cell in cells"
      :key="cell.key"
      :x="cell.x"
      :y="cell.y"
      :width="GRID_STEP"
      :height="GRID_STEP"
      fill="#000"
      :fill-opacity="cell.opacity"
    />
  </svg>
</template>

<script setup>
import { computed } from "vue";
import { useStore } from "vuex";
import { GRID_STEP } from "@/config/game";
import { getMapSize } from "@/utils/worldConfig";

const store = useStore();

const mapSize = getMapSize();
const halfMap = mapSize / 2;

const style = {
  position: "absolute",
  left: `${-halfMap}px`,
  top: `${-halfMap}px`,
  width: `${mapSize}px`,
  height: `${mapSize}px`,
  overflow: "hidden",
  pointerEvents: "none",
};

const activeFog = computed(() => {
  const groupId = String(store.state.game.buildGroup ?? "group1");
  return (
    store.state.map.fog?.[groupId] ?? {
      visible: {},
      explored: {},
    }
  );
});

const cells = computed(() => {
  const result = [];

  // Индексы клеток, которые хотя бы частично попадают в границы карты.
  const minCell = Math.ceil((-halfMap - GRID_STEP / 2) / GRID_STEP);
  const maxCell = Math.floor((halfMap + GRID_STEP / 2) / GRID_STEP);

  const { visible, explored } = activeFog.value;

  for (let cellY = minCell; cellY <= maxCell; cellY++) {
    for (let cellX = minCell; cellX <= maxCell; cellX++) {
      const key = `${cellX}:${cellY}`;

      // Видимую клетку затемнять не нужно.
      if (visible[key]) continue;

      result.push({
        key,
        x: cellX * GRID_STEP + halfMap - GRID_STEP / 2,
        y: cellY * GRID_STEP + halfMap - GRID_STEP / 2,
        opacity: explored[key] ? 0.58 : 0.94,
      });
    }
  }

  return result;
});
</script>

<style scoped>
.fog-of-war {
  display: block;
  z-index: 10;
}
</style>
