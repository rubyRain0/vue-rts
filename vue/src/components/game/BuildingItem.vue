<template>
  <div
    class="building"
    :class="{ 'building--selected': isSelected }"
    :style="rootStyle"
    @click.stop="onClick"
  >
    <div class="building__billboard" :style="billboardStyle">
      <svg
        class="building__sprite"
        :width="box.width"
        :height="box.height"
        :viewBox="box.viewBox"
        aria-hidden="true"
      >
        <!-- Боковые грани -->
        <polygon
          v-for="face in box.sideFaces"
          :key="face.key"
          :points="face.points"
          :fill="face.fill"
          stroke="rgba(0, 0, 0, 0.55)"
          stroke-width="0.8"
          stroke-linejoin="round"
        />

        <!-- Верхняя грань -->
        <polygon
          :points="box.topPoints"
          :fill="box.topFill"
          stroke="rgba(0, 0, 0, 0.55)"
          stroke-width="0.8"
          stroke-linejoin="round"
        />

        <!-- Склад: светлая площадка на верхней грани -->
        <polygon
          v-if="box.markerPoints"
          :points="box.markerPoints"
          fill="rgba(230, 214, 168, 0.85)"
          stroke="#1a1a1a"
          stroke-width="1"
          stroke-linejoin="round"
        />

        <!-- Область клика -->
        <rect
          class="building__hit"
          :x="box.hit.x"
          :y="box.hit.y"
          :width="box.hit.width"
          :height="box.hit.height"
          fill="transparent"
          pointer-events="all"
          @click.stop="onClick"
        />
      </svg>
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useStore } from "vuex";
import { ISO_ROTATION_DEG, ISO_SCALE_Y } from "@/config/game";
import { isoBoxGeometry, buildingDepth } from "@/utils/isoBox";

const props = defineProps({
  building: { type: Object, required: true },
});

const store = useStore();
const isSelected = computed(() =>
  store.getters["game/isBuildingSelected"](props.building.id),
);

const footprint = computed(() => {
  const b = props.building;

  return {
    width: b.width ?? b.size,
    height: b.height ?? b.size,
  };
});

const box = computed(() => {
  const b = props.building;
  const { width, height } = footprint.value;

  return isoBoxGeometry({
    width,
    height,
    depth: buildingDepth(b.type),
    color: store.getters["map/groupInfo"](b.group).color,
    marker: Boolean(b.storage),
  });
});

const rootStyle = computed(() => {
  const b = props.building;
  const { width, height } = footprint.value;

  return {
    left: `${b.position.x - width / 2}px`,
    top: `${b.position.y - height / 2}px`,
    width: `${width}px`,
    height: `${height}px`,
  };
});

// Спрайт разворачиваем обратно к экрану: грани куба не наклоняются
// вместе с изометрической сценой
const billboardStyle = computed(() => ({
  width: `${box.value.width}px`,
  height: `${box.value.height}px`,
  marginLeft: `${-box.value.width / 2}px`,
  marginTop: `${-box.value.height / 2}px`,
  transform: `rotate(${-ISO_ROTATION_DEG}deg) scale(1, ${1 / ISO_SCALE_Y})`,
}));

const onClick = () => store.dispatch("events/clickBuilding", props.building.id);
</script>

<style scoped lang="scss">
.building {
  position: absolute;
  cursor: pointer;

  &__billboard {
    position: absolute;
    left: 50%;
    top: 50%;
    transform-origin: center center;
    pointer-events: none;
  }

  &__sprite {
    display: block;
    overflow: visible;
  }

  &__hit {
    cursor: pointer;
    pointer-events: all;
  }

  // Выделение — только рамка по пятну на земле, как у прежних зданий
  &--selected {
    box-shadow: 0 0 0 2px #8a6010;
  }
}
</style>