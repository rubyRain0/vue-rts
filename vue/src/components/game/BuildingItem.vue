<template>
  <div
    class="building"
    :class="{
      'building--selected': isSelected,
      'building--storage': isStorage
    }"
    :style="style"
    @click.stop="() => onClick()"
  ></div>
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from 'vuex';

const props = defineProps({
  building: { type: Object, required: true }
});

const store = useStore();
const isSelected = computed(() =>
  store.getters['game/isBuildingSelected'](props.building.id)
);
// Склад для добычи: отмечаем, чтобы отличать хозяйственную постройку от казарм
const isStorage = computed(() => Boolean(props.building.storage));

const style = computed(() => {
  const b = props.building;

  const width = b.width ?? b.size;
  const height = b.height ?? b.size;

  return {
    left: `${b.position.x - width / 2}px`,
    top: `${b.position.y - height / 2}px`,
    width: `${width}px`,
    height: `${height}px`,
    // Цвет — цвет фракции из сценария: смена цвета в редакторе видна сразу
    background: store.getters['map/groupInfo'](b.group).color
  };
});

const onClick = () => store.dispatch('events/clickBuilding', props.building.id);
</script>

<style scoped lang="scss">
.building {
  position: absolute;
  border: 1px solid #1a1a1a;
  cursor: pointer;

  &--selected {
    border-color: #8a6010;
    box-shadow: 0 0 0 2px #8a6010;
  }

  // Склад: пунктирная внутренняя рамка и маркер-ящик по центру
  &--storage {
    border-style: dashed;

    &::after {
      content: "";
      position: absolute;
      left: 50%;
      top: 50%;
      width: 40%;
      height: 40%;
      margin: -20% 0 0 -20%;
      box-sizing: border-box;
      background: rgba(230, 214, 168, 0.85);
      border: 1px solid #1a1a1a;
    }
  }
}
</style>