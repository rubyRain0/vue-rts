<template>
  <div
    class="unit"
    :class="{
      'unit--selected': isSelected,
      'unit--focused': isFocused,
      'unit--gatherer': isGatherer,
      'unit--working': isWorking,
    }"
    :style="style"
    @click.stop="onClick"
  >
    <div class="unit__billboard" :style="billboardStyle">
      <svg
        class="unit__sprite"
        width="48"
        height="64"
        viewBox="-24 -32 48 64"
        aria-hidden="true"
      >
        <!-- Тень на земле -->
        <polygon :points="geometry.shadowPoints" fill="rgba(0, 0, 0, 0.28)" />

        <!-- Кольцо выделения -->
        <polygon
          v-if="isSelected || isFocused"
          class="unit__ring"
          :class="{ 'unit__ring--focused': isFocused }"
          points="-13,0 0,6.5 13,0 0,-6.5"
        />

        <!-- Боковые грани -->
        <polygon
          v-for="face in geometry.sideFaces"
          :key="face.key"
          :points="face.points"
          :fill="face.fill"
          stroke="rgba(0, 0, 0, 0.55)"
          stroke-width="0.6"
          stroke-linejoin="round"
        />

        <!-- Полоса на передней грани -->
        <polygon
          v-if="geometry.frontBand"
          :points="geometry.frontBand.points"
          fill="rgba(255, 255, 255, 0.32)"
        />

        <!-- Верхняя грань -->
        <polygon
          :points="geometry.topPoints"
          :fill="geometry.topFill"
          stroke="rgba(0, 0, 0, 0.55)"
          stroke-width="0.6"
          stroke-linejoin="round"
        />

        <!-- Стрелка направления -->
        <polygon
          :points="geometry.arrowPoints"
          fill="rgba(20, 20, 20, 0.55)"
          stroke="rgba(255, 255, 255, 0.55)"
          stroke-width="0.5"
          stroke-linejoin="round"
        />

        <!-- Индикатор рабочего -->
        <polygon
          v-if="isGatherer"
          :points="geometry.badgePoints"
          fill="#f5d76e"
          stroke="rgba(0, 0, 0, 0.6)"
          stroke-width="0.6"
        />

        <!-- Переносимый ресурс -->
        <circle
          v-if="cargo"
          :cx="cargo.x"
          :cy="cargo.y"
          r="3"
          :fill="cargo.color"
          stroke="rgba(0, 0, 0, 0.65)"
          stroke-width="0.8"
        />

        <!-- Область клика -->
        <rect
          class="unit__hit"
          :x="geometry.hit.x"
          :y="geometry.hit.y"
          :width="geometry.hit.width"
          :height="geometry.hit.height"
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

import {
  ISO_ROTATION_DEG,
  ISO_SCALE_Y,
  UNIT_RADIUS,
  resourceKindById,
} from "@/config/game";

const props = defineProps({
  unit: {
    type: Object,
    required: true,
  },
});

const store = useStore();

// Состояния юнита
const isSelected = computed(() =>
  store.getters["game/isUnitSelected"](props.unit.id),
);

const isFocused = computed(
  () => isSelected.value && store.state.game.focusedUnitId === props.unit.id,
);

const isGatherer = computed(() => Boolean(props.unit.gatherer));
const isWorking = computed(() => Boolean(props.unit.gatherTarget));

const color = computed(
  () => store.getters["map/groupInfo"](props.unit.group).color,
);

// Направление движения -> угол поворота модели
const DIRECTION_YAW = {
  s: 0,
  se: 45,
  e: 90,
  ne: 135,
  n: 180,
  nw: 225,
  w: 270,
  sw: 315,
};

// Размеры разных типов юнитов
const BOX_BY_TYPE = {
  worker: { half: 5.5, height: 15 },
  archer: { half: 5.8, height: 18 },
  heavy: { half: 7.5, height: 21 },
  swordsman: { half: 6.5, height: 18 },
};

const DEFAULT_BOX = {
  half: 6.5,
  height: 18,
};

// Проекция должна соответствовать преобразованию GameWorld:
// rotate(45deg) + scaleY(0.5)
const ISO_ANGLE = (ISO_ROTATION_DEG * Math.PI) / 180;

const ISO_X = Math.cos(ISO_ANGLE);
const ISO_Y = Math.sin(ISO_ANGLE) * ISO_SCALE_Y;

// Преобразование HEX в RGB
const hexToRgb = (hex) => {
  const value = String(hex ?? "#888888").replace("#", "");

  const full =
    value.length === 3
      ? value
          .split("")
          .map((char) => char + char)
          .join("")
      : value;

  const number = parseInt(full, 16);

  if (Number.isNaN(number)) {
    return { r: 136, g: 136, b: 136 };
  }

  return {
    r: (number >> 16) & 255,
    g: (number >> 8) & 255,
    b: number & 255,
  };
};

// Изменение яркости цвета
const shade = (hex, factor) => {
  const { r, g, b } = hexToRgb(hex);
  const amount = Math.max(0.3, Math.min(1.6, factor));

  const mix = (channel) => {
    if (amount >= 1) {
      const t = Math.min(1, amount - 1);
      return channel + (255 - channel) * t;
    }

    return channel * amount;
  };

  return `rgb(
    ${Math.round(mix(r))},
    ${Math.round(mix(g))},
    ${Math.round(mix(b))}
  )`;
};

const geometry = computed(() => {
  const box = BOX_BY_TYPE[props.unit.type] ?? DEFAULT_BOX;
  const half = box.half;
  const height = box.height;

  const direction = props.unit.direction || "s";
  const yaw = ((DIRECTION_YAW[direction] ?? 0) * Math.PI) / 180;

  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);

  // Поворот точки вокруг вертикальной оси.
  // При yaw = 0 передняя сторона направлена на юг.
  const rotate = (x, z) => ({
    x: x * cos + z * sin,
    z: -x * sin + z * cos,
  });

  // Проекция координат мира в экранные координаты спрайта.
  // y направлена вверх.
  const project = (x, z, y = 0) => ({
    x: (x - z) * ISO_X,
    y: (x + z) * ISO_Y - y,
  });

  // Четыре угла основания.
  const localCorners = [
    [half, half],
    [half, -half],
    [-half, -half],
    [-half, half],
  ];

  const corners = localCorners.map(([x, z]) => rotate(x, z));

  const base = corners.map((point) => project(point.x, point.z));

  const top = corners.map((point) => project(point.x, point.z, height));

  const toPoints = (points) =>
    points
      .map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`)
      .join(" ");

  // Описание боковых граней.
  const faces = [
    {
      key: "right",
      a: 1,
      b: 0,
      normal: rotate(1, 0),
    },
    {
      key: "back",
      a: 2,
      b: 1,
      normal: rotate(0, -1),
    },
    {
      key: "left",
      a: 3,
      b: 2,
      normal: rotate(-1, 0),
    },
    {
      key: "front",
      a: 0,
      b: 3,
      normal: rotate(0, 1),
    },
  ];

  // Камера находится со стороны положительных X и Z.
  const visible = faces.filter((face) => face.normal.x + face.normal.z > 0.001);

  // Дальние грани рисуем первыми.
  visible.sort((a, b) => {
    const depthA =
      corners[a.a].x + corners[a.a].z + corners[a.b].x + corners[a.b].z;

    const depthB =
      corners[b.a].x + corners[b.a].z + corners[b.b].x + corners[b.b].z;

    return depthA - depthB;
  });

  const sideFaces = visible.map((face) => {
    const light = 0.52 + 0.3 * face.normal.x + 0.18 * face.normal.z;

    return {
      key: face.key,
      points: toPoints([base[face.a], base[face.b], top[face.b], top[face.a]]),
      fill: shade(color.value, light),
    };
  });

  // Полоса на передней грани.
  const front = faces.find((face) => face.key === "front");

  const frontVisible = front.normal.x + front.normal.z > 0.001;

  const lerp = (from, to, t) => ({
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
  });

  const frontBand = frontVisible
    ? {
        points: toPoints([
          lerp(base[front.a], top[front.a], 0.5),
          lerp(base[front.b], top[front.b], 0.5),
          lerp(base[front.b], top[front.b], 0.72),
          lerp(base[front.a], top[front.a], 0.72),
        ]),
      }
    : null;

  // Стрелка всегда направлена вдоль локальной передней стороны.
  // Поскольку основание уже повёрнуто, стрелка поворачивается вместе с ним.
  const length = Math.min(half * 0.85, 5.5);
  const side = Math.min(half * 0.42, 2.6);

  const arrowLocal = [
    [0, length],
    [side, -1.4],
    [-side, -1.4],
  ];

  const arrowPoints = toPoints(
    arrowLocal.map(([x, z]) => {
      const point = rotate(x, z);
      return project(point.x, point.z, height);
    }),
  );

  // Тень на земле
  const shadowPoints = toPoints(
    base.map((point) => ({
      x: point.x * 1.18,
      y: point.y * 1.18 + 1,
    })),
  );

  // Бейдж рабочего
  const badgePoint = project(half + 3, -half, height + 1);

  const badgePoints = toPoints([
    { x: badgePoint.x, y: badgePoint.y - 3 },
    { x: badgePoint.x + 3, y: badgePoint.y },
    { x: badgePoint.x, y: badgePoint.y + 3 },
    { x: badgePoint.x - 3, y: badgePoint.y },
  ]);

  // Границы спрайта для клика.
  const allPoints = [...base, ...top];

  const minX = Math.min(...allPoints.map((point) => point.x));
  const maxX = Math.max(...allPoints.map((point) => point.x));
  const minY = Math.min(...allPoints.map((point) => point.y));
  const maxY = Math.max(...allPoints.map((point) => point.y));

  const hitPadding = 6;

  return {
    topPoints: toPoints(top),
    topFill: shade(color.value, 1.28),
    sideFaces,
    frontBand,
    arrowPoints,
    shadowPoints,
    badgePoints,

    hit: {
      x: minX - hitPadding,
      y: minY - hitPadding,
      width: maxX - minX + hitPadding * 2,
      height: maxY - minY + hitPadding * 2,
    },
  };
});

// Позиция корневого элемента на карте
const style = computed(() => ({
  left: `${props.unit.position.x}px`,
  top: `${props.unit.position.y}px`,
  width: `${UNIT_RADIUS * 2}px`,
  height: `${UNIT_RADIUS * 2}px`,
  marginLeft: `${-UNIT_RADIUS}px`,
  marginTop: `${-UNIT_RADIUS}px`,
}));

// Компенсация трансформации изометрического мира.
// SVG рисуется в экранных координатах, поэтому его грани
// не наклоняются вместе с родительской сценой.
const billboardStyle = computed(() => ({
  transform: `rotate(${-ISO_ROTATION_DEG}deg) scaleY(${1 / ISO_SCALE_Y})`,
}));

// Груз в руках сборщика
const cargo = computed(() => {
  const unit = props.unit;

  if (!unit.gatherer || !unit.carryCapacity || !unit.carryAmount) {
    return null;
  }

  return {
    x: 7,
    y: -2,
    color: resourceKindById(unit.carryKind).color,
  };
});

const onClick = () => {
  store.dispatch("events/clickUnit", props.unit.id);
};
</script>

<style scoped lang="scss">
.unit {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;

  &__billboard {
    position: absolute;
    left: 50%;
    top: 50%;

    width: 48px;
    height: 64px;

    margin-left: -24px;
    margin-top: -32px;

    transform-origin: center center;
    pointer-events: none;
  }

  &__sprite {
    display: block;
    width: 48px;
    height: 64px;
    overflow: visible;
  }

  &__hit {
    cursor: pointer;
    pointer-events: all;
  }

  // Кольцо выделения
  &__ring {
    fill: none;
    stroke: rgba(255, 255, 255, 0.9);
    stroke-width: 1.2;
    stroke-dasharray: 2 1;
  }

  &__ring--focused {
    stroke: #ffe66d;
    stroke-width: 1.7;
    stroke-dasharray: none;
  }

  // Состояния юнита
  &--selected {
    .unit__sprite {
      filter: drop-shadow(0 0 2px rgba(255, 255, 255, 0.7));
    }
  }

  &--focused {
    .unit__sprite {
      filter: drop-shadow(0 0 4px rgba(255, 230, 109, 0.9));
    }
  }

  &--working {
    .unit__sprite {
      filter: brightness(1.12) saturate(1.15);
    }
  }

  &--gatherer {
    // Класс оставлен для будущих визуальных состояний сборщика.
  }
}
</style>
