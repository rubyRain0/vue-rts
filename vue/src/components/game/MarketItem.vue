<template>
  <div
    class="market"
    :class="{ 'market--selected': isSelected }"
    :style="style"
    title="Нейтральный рынок"
    @click.stop="onClick"
  >
    <div class="market__billboard" :style="billboardStyle">
      <img
        class="market__sprite"
        :src="marketSprite"
        :style="spriteStyle"
        alt="Рыночная лавка"
        draggable="false"
      />
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";
import { useStore } from "vuex";
import { ISO_ROTATION_DEG, ISO_SCALE_Y } from "@/config/game";
import { ISO_X, ISO_Y } from "@/utils/isoBox";
import marketSprite from "@/assets/resources/market.svg";

const props = defineProps({ market: { type: Object, required: true } });
const store = useStore();

const width = computed(() => props.market.width ?? props.market.size ?? 96);
const height = computed(() => props.market.height ?? width.value);

const isSelected = computed(() =>
  store.getters["game/isMarketSelected"](props.market.id),
);

const style = computed(() => ({
  left: `${props.market.position.x - width.value / 2}px`,
  top: `${props.market.position.y - height.value / 2}px`,
  width: `${width.value}px`,
  height: `${height.value}px`,
}));

const billboardStyle = {
  transform: `rotate(${-ISO_ROTATION_DEG}deg) scale(1, ${1 / ISO_SCALE_Y})`,
};

const spriteWidth = computed(() =>
  Math.round((width.value + height.value) * ISO_X * 0.78),
);

const anchorOffset = computed(
  () =>
    ((width.value + height.value) / 2) * ISO_Y + spriteWidth.value * 0.17,
);

const spriteStyle = computed(() => ({
  width: `${spriteWidth.value}px`,
  transform: `translate(-50%, calc(-100% + ${anchorOffset.value}px))`,
}));

const onClick = () => store.dispatch("events/clickMarket", props.market.id);
</script>

<style scoped lang="scss">
.market {
  position: absolute;
  cursor: pointer;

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
    pointer-events: auto;
    transition: filter 0.08s;
  }
  
  &--selected {
    box-shadow: 0 0 0 2px #8a6010;

    .market__sprite {
      filter: drop-shadow(0 0 3px rgba(255, 230, 109, 0.9));
    }
  }

  &:hover &__sprite {
    filter: brightness(1.1);
  }
}
</style>