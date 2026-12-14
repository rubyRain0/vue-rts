<template>
  <Teleport to="body">
    <div v-if="visible" class="save-load" @click.self="$emit('close')">
      <div class="save-load__panel">
        <h3 class="save-load__title">Сохранение / Загрузка</h3>

        <div class="save-load__slots">
          <div
            v-for="(slot, index) in slots"
            :key="index"
            class="save-load__slot"
            :class="{ 'save-load__slot--empty': !slot }"
          >
            <div class="save-load__slot-info">
              <strong>Слот {{ index + 1 }}</strong>
              <span v-if="slot" class="save-load__slot-date">
                {{ formatDate(slot.savedAt) }}
              </span>
              <span v-if="slot" class="save-load__slot-time">
                Время игры: {{ formatTime(slot.gameTime) }}
              </span>
              <span v-if="!slot" class="save-load__slot-empty">Пусто</span>
            </div>

            <div class="save-load__slot-actions">
              <button
                class="save-load__button save-load__button--save"
                @click="saveToSlot(index)"
                :disabled="isSaving"
              >
                Сохранить
              </button>
              <button
                class="save-load__button save-load__button--load"
                @click="loadFromSlot(index)"
                :disabled="!slot || isLoading"
              >
                Загрузить
              </button>
              <button
                class="save-load__button save-load__button--delete"
                @click="deleteSlot(index)"
                :disabled="!slot"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>

        <button class="save-load__close" @click="$emit('close')">Закрыть</button>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, ref } from "vue";
import { useStore } from "vuex";

defineProps({
  visible: { type: Boolean, default: false },
});

defineEmits(["close"]);

const store = useStore();
const isSaving = ref(false);
const isLoading = ref(false);

const slots = computed(() => store.getters["save/getAllSlots"] || []);

const saveToSlot = async (index) => {
  isSaving.value = true;
  try {
    await store.dispatch("save/saveGame", index);
  } finally {
    isSaving.value = false;
  }
};

const loadFromSlot = async (index) => {
  isLoading.value = true;
  try {
    const success = await store.dispatch("save/loadGame", index);
    if (success) {
      setTimeout(() => {
        // Закрытие панели после успешной загрузки
      }, 100);
    }
  } finally {
    isLoading.value = false;
  }
};

const deleteSlot = async (index) => {
  if (confirm(`Удалить сохранение в слоте ${index + 1}?`)) {
    await store.dispatch("save/deleteSave", index);
  }
};

const formatDate = (dateString) => {
  return new Date(dateString).toLocaleString("ru-RU");
};

const formatTime = (seconds) => {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, "0")}`;
};
</script>

<style scoped lang="scss">
.save-load {
  position: fixed;
  inset: 0;
  z-index: 10002;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.7);

  &__panel {
    background: rgba(30, 30, 30, 0.98);
    border: 2px solid #444;
    border-radius: 12px;
    padding: 24px;
    min-width: 420px;
    color: #fff;
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.6);
  }

  &__title {
    margin: 0 0 16px;
    text-align: center;
    font-size: 20px;
  }

  &__slots {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 16px;
  }

  &__slot {
    background: rgba(50, 50, 50, 0.8);
    border: 1px solid #555;
    border-radius: 6px;
    padding: 12px;

    &--empty {
      opacity: 0.6;
    }
  }

  &__slot-info {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 8px;
  }

  &__slot-date,
  &__slot-time {
    font-size: 12px;
    color: #aaa;
  }

  &__slot-empty {
    font-size: 12px;
    color: #888;
    font-style: italic;
  }

  &__slot-actions {
    display: flex;
    gap: 8px;
  }

  &__button {
    flex: 1;
    padding: 8px 12px;
    border: none;
    border-radius: 4px;
    cursor: pointer;
    font-size: 13px;
    font-weight: 600;
    color: #fff;

    &:disabled {
      background: #555;
      cursor: not-allowed;
    }

    &--save {
      background: #2a5;

      &:hover:not(:disabled) {
        background: #3b6;
      }
    }

    &--load {
      background: #315779;

      &:hover:not(:disabled) {
        background: #3d719e;
      }
    }

    &--delete {
      background: #a33;

      &:hover:not(:disabled) {
        background: #b44;
      }
    }
  }

  &__close {
    width: 100%;
    padding: 10px;
    background: #444;
    color: #fff;
    border: none;
    border-radius: 6px;
    cursor: pointer;
    font-size: 14px;

    &:hover {
      background: #555;
    }
  }
}
</style>