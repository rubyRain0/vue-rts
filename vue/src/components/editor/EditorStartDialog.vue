<template>
  <div class="start-dialog">
    <h2 class="start-dialog__title">Новая карта</h2>

    <label class="start-dialog__field">
      <span class="start-dialog__label">Название</span>
      <input
        v-model="name"
        class="start-dialog__input"
        type="text"
        maxlength="60"
      />
    </label>

    <label class="start-dialog__field">
      <span class="start-dialog__label">
        Сторона карты: {{ tiles }} × {{ tiles }} секций
      </span>
      <input
        v-model.number="tiles"
        class="start-dialog__range"
        type="range"
        :min="MIN_MAP_TILES"
        :max="MAX_MAP_TILES"
        step="1"
      />
      <span class="start-dialog__note">
        Секция — одна клетка местности. Размер задаётся один раз при создании
        карты
      </span>
    </label>

    <div class="start-dialog__field">
      <span class="start-dialog__label">
        Фракций на карте (от 2 до 5)
      </span>
      <div class="start-dialog__row">
        <button
          v-for="count in FACTION_COUNTS"
          :key="count"
          class="start-dialog__toggle"
          :class="{ 'start-dialog__toggle--active': factions === count }"
          @click="factions = count"
        >
          {{ count }}
        </button>
      </div>
    </div>

    <div class="start-dialog__actions">
      <button
        class="start-dialog__button start-dialog__button--primary"
        @click="create"
      >
        Создать карту
      </button>
      <button class="start-dialog__button" @click="emit('cancel')">
        В меню
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref } from "vue";
import {
  DEFAULT_MAP_TILES,
  MAX_MAP_TILES,
  MIN_MAP_TILES,
} from "@/config/game";

const emit = defineEmits(["create", "cancel"]);

// Фракций на карте: от двух до пяти
const FACTION_COUNTS = [2, 3, 4, 5];

const name = ref("Новая карта");
const tiles = ref(DEFAULT_MAP_TILES);
const factions = ref(2);

const create = () => {
  emit("create", {
    name: name.value,
    tiles: tiles.value,
    factions: factions.value,
  });
};
</script>

<style scoped lang="scss">
.start-dialog {
  width: clamp(340px, 26vw, 460px);
  padding: 24px;
  background: #252525;
  border: 1px solid #6b9bc8;
  border-radius: 12px;
  color: #e8e8e8;
  font-family:
    -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);

  &__title {
    margin: 0 0 18px;
    font-size: 20px;
  }

  &__field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
  }

  &__label {
    font-size: 13px;
    color: #9fc4e8;
  }

  &__input {
    padding: 9px 11px;
    background: #161616;
    border: 1px solid #555;
    border-radius: 7px;
    color: #fff;
    font-size: 14px;
    outline: none;

    &:focus {
      border-color: #6b9bc8;
    }
  }

  &__range {
    width: 100%;
    accent-color: #6b9bc8;
  }

  &__note {
    font-size: 11px;
    color: #8a8a8a;
    line-height: 1.4;
  }

  &__row {
    display: flex;
    gap: 8px;
  }

  &__toggle {
    min-width: 46px;
    padding: 8px 0;
    background: #1f1f1f;
    border: 1px solid #555;
    border-radius: 7px;
    color: #ccc;
    font-size: 14px;
    cursor: pointer;

    &--active {
      background: #315779;
      border-color: #6b9bc8;
      color: #fff;
    }
  }

  &__actions {
    display: flex;
    gap: 8px;
    margin-top: 20px;
  }

  &__button {
    flex: 1;
    padding: 10px 14px;
    background: #252525;
    border: 1px solid #555;
    border-radius: 7px;
    color: #e8e8e8;
    font-size: 14px;
    cursor: pointer;

    &:hover {
      background: #414141;
    }

    &--primary {
      background: #315779;
      border-color: #6b9bc8;

      &:hover {
        background: #3d719e;
      }
    }
  }
}
</style>
