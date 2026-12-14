<template>
  <svg
    class="terrain-layer"
    :style="layerStyle"
    :width="mapSize"
    :height="mapSize"
    :viewBox="`0 0 ${mapSize} ${mapSize}`"
    overflow="hidden"
  >
    <defs>
      <!-- Размытие песчаного берега -->
      <filter id="shore-blur" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="16" />
      </filter>

      <!-- Светлая открытая почва -->
      <filter id="soil-patches" x="0%" y="0%" width="100%" height="100%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.004 0.005"
          numOctaves="2"
          seed="12"
          result="noise"
        />

        <feColorMatrix
          in="noise"
          type="matrix"
          values="
            0 0 0 0 0.42
            0 0 0 0 0.34
            0 0 0 0 0.20
            1.1 1.1 1.1 0 -1.55
          "
        />

        <feGaussianBlur stdDeviation="4" />
      </filter>

      <!-- Тёмная открытая почва -->
      <filter id="soil-patches-dark" x="0%" y="0%" width="100%" height="100%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.004 0.005"
          numOctaves="2"
          seed="27"
          result="noise"
        />

        <feColorMatrix
          in="noise"
          type="matrix"
          values="
            0 0 0 0 0.12
            0 0 0 0 0.09
            0 0 0 0 0.05
            1.5 1.5 1.5 0 -2.0
          "
        />

        <feGaussianBlur stdDeviation="4" />
      </filter>

      <!-- Градиент глубины воды -->
      <linearGradient id="water-depth" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#245d83" />
        <stop offset="45%" stop-color="#397da5" />
        <stop offset="100%" stop-color="#1d5279" />
      </linearGradient>

      <!-- Неровная текстура воды -->
      <filter id="water-texture" x="0%" y="0%" width="100%" height="100%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.012 0.035"
          numOctaves="2"
          seed="18"
          result="noise"
        />
        <feColorMatrix
          in="noise"
          type="saturate"
          values="0"
          result="grayNoise"
        />
        <feBlend 
          in="SourceGraphic" 
          in2="grayNoise" 
          mode="soft-light" 
        />
      </filter>

      <!-- Ограничиваем эффекты границами реки -->
    <clipPath id="water-clip">
      <path
        v-for="(path, index) in waterPaths"
        :key="`water-clip-${index}`"
        :d="path"
      />
    </clipPath>
    </defs>

    <!-- Тёмные участки открытой почвы -->
    <rect
      x="0"
      y="0"
      :width="mapSize"
      :height="mapSize"
      fill="#302416"
      filter="url(#soil-patches-dark)"
      opacity="0.9"
    />

    <!-- Светлые участки открытой почвы -->
    <rect
      x="0"
      y="0"
      :width="mapSize"
      :height="mapSize"
      fill="#6b5733"
      filter="url(#soil-patches)"
      opacity="0.7"
    />
    <!-- Кустарники -->
    <BushLayer
      :map-size="mapSize"
      :water-paths="waterPaths"
    />

    <!-- Широкий внешний переход в землю -->
    <path
      v-for="(path, index) in waterPaths"
      :key="`sand-outer-${index}`"
      :d="path"
      fill="none"
      stroke="#756b49"
      stroke-width="90"
      stroke-linejoin="round"
      stroke-linecap="round"
      filter="url(#shore-blur)"
      opacity="0.75"
    />

    <!-- Средний слой песка -->
    <path
      v-for="(path, index) in waterPaths"
      :key="`sand-middle-${index}`"
      :d="path"
      fill="none"
      stroke="#a18e65"
      stroke-width="62"
      stroke-linejoin="round"
      stroke-linecap="round"
      filter="url(#shore-blur)"
      opacity="0.85"
    />

    <!-- Светлый песок непосредственно у воды -->
    <path
      v-for="(path, index) in waterPaths"
      :key="`sand-inner-${index}`"
      :d="path"
      fill="none"
      stroke="#bba77c"
      stroke-width="34"
      stroke-linejoin="round"
      stroke-linecap="round"
      filter="url(#shore-blur)"
      opacity="0.9"
    />

    <!-- Вода -->
    <path
      v-for="(path, index) in waterPaths"
      :key="`water-${index}`"
      class="terrain-layer__water"
      :d="path"
      :fill="TERRAIN_COLORS.water"
    />

    <!-- Глубина и неоднородность воды -->
    <g clip-path="url(#water-clip)">
      <rect
        x="0"
        y="0"
        :width="mapSize"
        :height="mapSize"
        fill="url(#water-depth)"
        opacity="0.55"
      />

      <!-- Мягкая текстура водной поверхности -->
      <rect
        x="0"
        y="0"
        :width="mapSize"
        :height="mapSize"
        fill="#397da5"
        filter="url(#water-texture)"
        opacity="0.22"
      />
    </g>
  </svg>
</template>

<script setup>
import { computed } from 'vue';
import { TERRAIN_COLORS } from '@/config/game';
import { getWaterContours } from '@/utils/terrainGrid';
import { useWorldSize } from '@/utils/worldConfig';
import BushLayer from './BushLayer.vue';

// Размер карты задаётся сценарием, а не константой конфигурации
const { mapSize, terrainVersion } = useWorldSize();

// Контур воды в координатах SVG: мир смещён так, что его центр — в нуле
const terrainPath = (points, size) => {
  const coords = points.map(([x, y]) => ({
    x: x + size / 2,
    y: y + size / 2
  }));

  const isEdgePoint = (p) =>
    p.x <= 0 || p.x >= size ||
    p.y <= 0 || p.y >= size;

  const midpoint = (a, b) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2
  });

  const count = coords.length;
  const first = midpoint(coords[count - 1], coords[0]);

  let path = `M ${first.x} ${first.y}`;

  for (let i = 0; i < count; i++) {
    const current = coords[i];
    const next = coords[(i + 1) % count];
    const middle = midpoint(current, next);

    const sameEdge =
      (current.x === next.x && (current.x === 0 || current.x === size)) ||
      (current.y === next.y && (current.y === 0 || current.y === size));

    if (sameEdge) {
      path += ` L ${next.x} ${next.y}`;
    } else if (isEdgePoint(current) && isEdgePoint(next)) {
      path += ` L ${next.x} ${next.y}`;
    } else {
      path += ` Q ${current.x} ${current.y} ${middle.x} ${middle.y}`;
    }
  }

  return path + ' Z';
};

// Вода пересчитывается при правке местности в редакторе карты
const waterPaths = computed(() => {
  // Зависимость от поколения местности: его увеличивает каждая правка клеток
  terrainVersion.value;

  return getWaterContours().map((contour) =>
    terrainPath(contour, mapSize.value)
  );
});

// Слой местности прижат к левому верхнему углу карты
const layerStyle = computed(() => ({
  left: `${-mapSize.value / 2}px`,
  top: `${-mapSize.value / 2}px`,
}));
</script>

<style scoped lang="scss">
.terrain-layer {
  position: absolute;
  pointer-events: none;
  overflow: hidden;

  &__water {
    stroke: rgba(170, 210, 225, 0.8);
    stroke-width: 5px;
    stroke-linejoin: round;
  }
}
</style>

