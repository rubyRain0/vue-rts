<template>
  <div
    class="resource"
    :class="{ 'resource--selected': isSelected }"
    :style="style"
    @click.stop="() => onClick()"
  >
    <!-- Спрайт из src/assets/resources, развёрнутый обратно к экрану -->
    <div v-if="spriteUrl" class="resource__billboard" :style="billboardStyle">
      <img
        class="resource__sprite"
        :src="spriteUrl"
        :style="spriteStyle"
        :alt="resource.label"
        draggable="false"
      />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from 'vuex';
import { ISO_ROTATION_DEG, ISO_SCALE_Y } from '@/config/game';
import {
  RESOURCE_SPRITE_FILES,
  RESOURCE_SPRITES,
  RESOURCE_DEPLETION,
  resourceStage
} from '@/config/resourceAssets';

const props = defineProps({
  resource: { type: Object, required: true }
});

const store = useStore();

const isSelected = computed(() =>
  store.getters['game/isResourceSelected'](props.resource.id)
);

const size = computed(() => props.resource.width ?? props.resource.size ?? 48);

const style = computed(() => {
  const r = props.resource;

  const width = r.width ?? r.size;
  const height = r.height ?? r.size;

  return {
    left: `${r.position.x - width / 2}px`,
    top: `${r.position.y - height / 2}px`,
    width: `${width}px`,
    height: `${height}px`
  };
});

// Остаток ресурса: 1 - полный объект, 0 - выработан
const ratio = computed(() => {
  const { amount, maxAmount } = props.resource;
  if (!maxAmount) return 1;

  return Math.max(0, Math.min(1, amount / maxAmount));
});

const settings = computed(() => RESOURCE_SPRITES[props.resource.type] ?? {});

// Стадия истощения объекта: full, half или low
const stage = computed(() => resourceStage(ratio.value));

// Спрайт текущей стадии истощения
const spriteUrl = computed(() => {
  const byStage = RESOURCE_SPRITE_FILES[props.resource.type];
  if (!byStage) return null;

  return (
    byStage[stage.value] ??
    byStage.full ??
    Object.values(byStage)[0] ??
    null
  );
});

// Выработанность объекта: 0 - полный, 1 - пустой.
// Готовые спрайты стадий уже показывают истощение, процедурное уменьшение
// включается только когда таких спрайтов нет.
const depletion = computed(() => {
  const byStage = RESOURCE_SPRITE_FILES[props.resource.type];
  const hasStageArt = Boolean(byStage?.[stage.value]);
  const value = hasStageArt ? 0 : 1 - ratio.value;

  return {
    scale: 1 - (settings.value.deplete ?? RESOURCE_DEPLETION.scale) * value,
    fade: value,
  };
});

const percent = (value) => Math.round(value * 1000) / 10;

const anchorPercent = computed(() => percent(settings.value.anchorY ?? 1));

// Мир повёрнут на 45 градусов и сжат по Y: спрайт разворачиваем обратно,
// чтобы он смотрел в экран и не был сплющен.
// Выработанный объект при этом бледнее и темнее свежего
const billboardStyle = computed(() => ({
  transform: `rotate(${-ISO_ROTATION_DEG}deg) scale(1, ${1 / ISO_SCALE_Y})`,
  filter:
    `saturate(${(1 - RESOURCE_DEPLETION.desaturate * depletion.value.fade).toFixed(2)}) ` +
    `brightness(${(1 - RESOURCE_DEPLETION.darken * depletion.value.fade).toFixed(2)})`,
}));

const spriteStyle = computed(() => {
  const sprite = settings.value;
  const hit = sprite.hit;

  const result = {
    width: `${size.value * (sprite.scale ?? 1.4)}px`,
    // anchorY - точка холста, которая встаёт в центр пятна: земля под объектом.
    // Уменьшение идёт вокруг этой точки, поэтому объект «садится» на землю
    transform:
      `translate(-50%, -${anchorPercent.value}%) ` +
      `scale(${depletion.value.scale.toFixed(3)})`,
    transformOrigin: `50% ${anchorPercent.value}%`,
  };

  // Кликабелен только рисунок, прозрачные поля холста клики не ловят
  if (hit) {
    result.pointerEvents = 'auto';
    result.clipPath =
      `inset(${percent(hit.top)}% ${percent(hit.right)}% ` +
      `${percent(hit.bottom)}% ${percent(hit.left)}%)`;
  }

  return result;
});

const onClick = () => store.dispatch('events/clickResource', props.resource.id);
</script>

<style scoped lang="scss">
.resource {
  position: absolute;
  cursor: pointer;

  // Контр-трансформ мира: точка отсчёта - центр пятна объекта
  &__billboard {
    position: absolute;
    left: 50%;
    top: 50%;
    transform-origin: 0 0;
    pointer-events: none;
  }

  &__sprite {
    position: absolute;
    left: 0;
    top: 0;
    display: block;
    max-width: none;
    cursor: pointer;
    user-select: none;
    pointer-events: none;
    transition: filter 0.08s;
  }

  // Выбранный объект: квадратная обводка по пятну на земле, как у зданий
  &--selected {
    box-shadow: 0 0 0 2px #8a6010;
  }

  &:hover &__sprite {
    filter: brightness(1.12);
  }
}
</style>
