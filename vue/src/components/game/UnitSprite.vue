<template>
  <div
    class="unit-sprite"
    :class="{ 
      'unit-sprite--selected': isSelected,
      'unit-sprite--archer': unit.type === 'archer',
      'unit-sprite--heavy': unit.type === 'heavy',
      'unit-sprite--worker': unit.type === 'worker',
    }"
    :style="style"
    @click="() => onClick($event)"
  >
    <div class="unit-sprite__shadow"></div>
    <div class="unit-sprite__body">
      <div class="unit-sprite__face unit-sprite__face--top"></div>
      <div class="unit-sprite__face unit-sprite__face--left"></div>
      <div class="unit-sprite__face unit-sprite__face--right"></div>
      
      <!-- Лук для лучника -->
      <div v-if="unit.type === 'archer'" class="unit-sprite__weapon unit-sprite__weapon--bow">
        <div class="unit-sprite__bow-string"></div>
      </div>

      <!-- Меч для мечника -->
      <div v-if="unit.type === 'swordsman'" class="unit-sprite__weapon unit-sprite__weapon--sword"></div>

      <!-- Топор для тяжёлого -->
      <div v-if="unit.type === 'heavy'" class="unit-sprite__weapon unit-sprite__weapon--axe"></div>

      <!-- Кирка для рабочего -->
      <div v-if="unit.type === 'worker'" class="unit-sprite__weapon unit-sprite__weapon--pickaxe"></div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from 'vuex';
import { useIsoMath } from '@/composables/useIsoMath';

const props = defineProps({ unit: { type: Object, required: true } });
const store = useStore();
const { gridToScreen } = useIsoMath();

const isSelected = computed(() => store.getters['game/isUnitSelected'](props.unit.id));

const style = computed(() => {
  const { screenX, screenY } = gridToScreen(props.unit.x, props.unit.y);
  return { left: `${screenX}px`, top: `${screenY}px` };
});

const onClick = (event) => {
  event.stopPropagation();
  store.dispatch('events/clickUnit', props.unit.id);
};
</script>

<style scoped lang="scss">
.unit-sprite {
  position: absolute;
  width: 40px;
  height: 55px;
  transform: translate(-50%, -100%);
  cursor: pointer;

  &:hover &__body {
    transform: translateY(-2px);
  }

  &__shadow {
    position: absolute;
    left: 50%;
    bottom: 0;
    width: 34px;
    height: 16px;
    background: rgba(0, 0, 0, 0.35);
    border-radius: 50%;
    transform: translate(-50%, 50%);
    filter: blur(1px);
  }

  &__body {
    position: absolute;
    left: 50%;
    bottom: 8px;
    width: 40px;
    height: 40px;
    margin-left: -20px;
    transition: transform 0.1s;
  }

  &__face {
    position: absolute;
    inset: 0;

    &--top {
      background: #e89c7c;
      clip-path: polygon(50% 0, 100% 25%, 50% 50%, 0 25%);
    }

    &--left {
      background: #8a3018;
      clip-path: polygon(0 25%, 50% 50%, 50% 100%, 0 75%);
    }

    &--right {
      background: #b04a28;
      clip-path: polygon(50% 50%, 100% 25%, 100% 75%, 50% 100%);
    }
  }

  // Оружие юнитов
  &__weapon {
    position: absolute;
    right: -6px;
    top: 50%;
    transform: translateY(-50%);
    pointer-events: none;

    // Лук для лучника
    &--bow {
      width: 6px;
      height: 28px;
      background: #8b5a2b;
      border-radius: 3px 3px 0 0;
      border: 2px solid #6b4420;
      border-bottom: none;

      &::before {
        content: '';
        position: absolute;
        left: 50%;
        top: 2px;
        width: 2px;
        height: 24px;
        background: #d0d0d0;
        transform: translateX(-50%);
      }
    }

    // Меч для мечника
    &--sword {
      width: 4px;
      height: 22px;
      background: #c0c0c0;
      border-radius: 2px 2px 0 0;
      border: 1px solid #909090;

      &::after {
        content: '';
        position: absolute;
        bottom: -4px;
        left: 50%;
        width: 10px;
        height: 4px;
        background: #6b4420;
        transform: translateX(-50%);
        border-radius: 2px;
      }
    }

    // Топор для тяжёлого
    &--axe {
      width: 4px;
      height: 20px;
      background: #6b4420;
      border-radius: 2px;

      &::before {
        content: '';
        position: absolute;
        top: -2px;
        left: -4px;
        width: 12px;
        height: 10px;
        background: #808080;
        border-radius: 2px;
        border: 1px solid #606060;
      }
    }

    // Кирка для рабочего
    &--pickaxe {
      width: 4px;
      height: 18px;
      background: #6b4420;
      border-radius: 2px;

      &::before {
        content: '';
        position: absolute;
        top: -2px;
        left: -6px;
        width: 16px;
        height: 6px;
        background: #808080;
        border-radius: 3px;
        border: 1px solid #606060;
      }
    }
  }

  // === Цвета для разных типов юнитов ===

  // Лучник: зелёный оттенок
  &--archer {
    .unit-sprite__face--top {
      background: #7cc48a;
    }

    .unit-sprite__face--left {
      background: #3a8a48;
    }

    .unit-sprite__face--right {
      background: #5aa868;
    }
  }

  // Тяжёлый боец: тёмно-серый
  &--heavy {
    .unit-sprite__face--top {
      background: #8a8a8a;
    }

    .unit-sprite__face--left {
      background: #4a4a4a;
    }

    .unit-sprite__face--right {
      background: #6a6a6a;
    }
  }

  // Рабочий: светло-коричневый
  &--worker {
    .unit-sprite__face--top {
      background: #d4a574;
    }

    .unit-sprite__face--left {
      background: #8a6a4a;
    }

    .unit-sprite__face--right {
      background: #b08a6a;
    }
  }

  // Выделение: золотистый оттенок
  &--selected {
    .unit-sprite__face--top {
      background: #ffd870;
    }

    .unit-sprite__face--left {
      background: #b08020;
    }

    .unit-sprite__face--right {
      background: #d0a040;
    }
  }
}
</style>