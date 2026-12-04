<template>
  <div
    class="unit"
    :class="{
      'unit--selected': isSelected,
      'unit--focused': isFocused,
      'unit--gatherer': isGatherer
    }"
    :style="style"
    @click.stop="() => onClick()"
  ></div>
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from 'vuex';
import { UNIT_RADIUS, groupById } from '@/config/game';

const props = defineProps({
  unit: { type: Object, required: true }
});

const store = useStore();
const isSelected = computed(() => store.getters['game/isUnitSelected'](props.unit.id));
// Юнит, выбранный для просмотра характеристик (Tab внутри выделения)
const isFocused = computed(
  () => isSelected.value && store.state.game.focusedUnitId === props.unit.id
);
// Добытчик (рабочий) — отмечаем меткой, чтобы отличать от бойцов
const isGatherer = computed(() => Boolean(props.unit.gatherer));
// Фон юнита — цвет его группы
const color = computed(() => groupById(props.unit.group).color);

const style = computed(() => ({
  left: `${props.unit.position.x}px`,
  top: `${props.unit.position.y}px`,
  width: `${UNIT_RADIUS * 2}px`,
  height: `${UNIT_RADIUS * 2}px`,
  marginLeft: `${-UNIT_RADIUS}px`,
  marginTop: `${-UNIT_RADIUS}px`,
  background: color.value
}));

const onClick = () => store.dispatch('events/clickUnit', props.unit.id);
</script>

<style scoped lang="scss">
.unit {
  position: absolute;
  border-radius: 50%;
  border: 1px solid #1a1a1a;
  cursor: pointer;
  transition: transform 0.08s;

  &--selected {
    border-color: #8a6010;
    box-shadow: 0 0 0 2px #8a6010;
  }

  &--focused {
    border-color: #a0d0ff;
    box-shadow:
      0 0 0 2px #a0d0ff,
      0 0 0 4px rgba(160, 208, 255, 0.4);
  }

  // Добытчик: пунктирный контур и метка груза в центре круга
  &--gatherer {
    border-style: dashed;

    &::after {
      content: "";
      position: absolute;
      left: 50%;
      top: 50%;
      width: 8px;
      height: 8px;
      margin: -4px 0 0 -4px;
      background: #e6d6a8;
      border: 1px solid #1a1a1a;
      transform: rotate(45deg);
    }
  }

  &:hover {
    transform: scale(1.1);
  }
}
</style>