<template>
  <div
    class="unit"
    :class="{
      'unit--selected': isSelected,
      'unit--focused': isFocused,
      'unit--gatherer': isGatherer,
      'unit--working': isWorking
    }"
    :style="style"
    @click.stop="() => onClick()"
  >
    <!-- Груз рабочего: круг заполняется цветом ресурса по мере добычи -->
    <div v-if="cargoStyle" class="unit__cargo" :style="cargoStyle"></div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from 'vuex';
import { UNIT_RADIUS, resourceKindById } from '@/config/game';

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
// Рабочий занят объектом с ресурсами
const isWorking = computed(() => Boolean(props.unit.gatherTarget));
// Цвет модели — цвет фракции из сценария
const color = computed(() => store.getters['map/groupInfo'](props.unit.group).color);

// Груз в руках: доля заполнения круга цветом добываемого ресурса
const cargoStyle = computed(() => {
  const unit = props.unit;

  if (!unit.gatherer || !unit.carryCapacity || !unit.carryAmount) return null;

  const percent = Math.min(1, unit.carryAmount / unit.carryCapacity) * 100;
  const kindColor = resourceKindById(unit.carryKind).color;

  return {
    background:
      `conic-gradient(${kindColor} 0 ${percent}%, ` +
      `rgba(0, 0, 0, 0.35) ${percent}% 100%)`
  };
});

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

  // Рабочий занят добычей: контур подсвечен (выделение важнее)
  &--working {
    border-color: #e6d6a8;
  }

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

  // Груз в руках: заливка круга по часовой стрелке
  &__cargo {
    position: absolute;
    inset: 2px;
    border-radius: 50%;
    pointer-events: none;
  }

  &:hover {
    transform: scale(1.1);
  }
}
</style>