<template>
  <Teleport to="body">
    <div
      v-if="market"
      class="market-dialog"
      @mousedown.stop
      @wheel.stop
      @contextmenu.stop
    >
      <div
        class="market-dialog__card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="market-dialog-title"
      >
        <button
          class="market-dialog__close"
          aria-label="Закрыть рынок"
          @click="close"
        >
          ×
        </button>
        <h2 id="market-dialog-title">Рынок</h2>
        <p class="market-dialog__owner">Обмен для нации «{{ groupName }}»</p>

        <div class="market-dialog__fields">
          <label>
            <span>Отдаёте</span>
            <select v-model="fromKind">
              <option v-for="kind in kinds" :key="kind.id" :value="kind.id">
                {{ kind.label }}
              </option>
            </select>
          </label>
          <span class="market-dialog__arrow">→</span>
          <label>
            <span>Получаете</span>
            <select v-model="toKind">
              <option v-for="kind in kinds" :key="kind.id" :value="kind.id">
                {{ kind.label }}
              </option>
            </select>
          </label>
        </div>

        <div class="market-dialog__amounts" aria-label="Количество ресурса для обмена">
          <button
            v-for="value in AMOUNTS"
            :key="value"
            :class="{ 'market-dialog__amount--active': amount === value }"
            @click="amount = value"
          >
            {{ value }}
          </button>
        </div>

        <div class="market-dialog__summary">
          <span>На складе: {{ stock[fromKind] ?? 0 }} {{ kindName(fromKind) }}</span>
          <strong>{{ amount }} {{ kindName(fromKind) }} → {{ received }} {{ kindName(toKind) }}</strong>
          <small>Комиссия 10%</small>
        </div>

        <p v-if="message" class="market-dialog__message">{{ message }}</p>

        <div class="market-dialog__actions">
          <button
            class="market-dialog__trade"
            :disabled="!canTrade"
            @click="trade"
          >
            Обменять
          </button>
          <button class="market-dialog__cancel" @click="close">Закрыть</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useStore } from "vuex";
import { RESOURCE_KINDS } from "@/config/game";

const store = useStore();
const AMOUNTS = [10, 50, 100];
const kinds = RESOURCE_KINDS;
const amount = ref(10);
const fromKind = ref("wood");
const toKind = ref("stone");
const message = ref("");

const marketId = computed(() => store.state.game.activeMarketId);
const groupId = computed(() => store.state.game.activeMarketGroupId);
const viewingGroupId = computed(() => store.state.game.buildGroup);
const market = computed(() =>
  marketId.value ? store.getters["map/getMarketById"](marketId.value) : null,
);
const groupName = computed(
  () => store.getters["map/groupInfo"](groupId.value)?.label ?? "неизвестная",
);
const stock = computed(() =>
  groupId.value ? store.getters["map/getGroupStock"](groupId.value) : {},
);
const received = computed(() => Math.floor(amount.value * 0.9));
const canTrade = computed(
  () =>
    Boolean(market.value) &&
    fromKind.value !== toKind.value &&
    (stock.value[fromKind.value] ?? 0) >= amount.value,
);

watch([marketId, groupId], () => {
  message.value = "";
  fromKind.value = "wood";
  toKind.value = "stone";
  amount.value = 10;
});

watch(viewingGroupId, (value) => {
  if (marketId.value && value !== groupId.value) close();
});

const kindName = (id) => kinds.find((kind) => kind.id === id)?.label ?? id;

const close = () => store.commit("game/CLOSE_MARKET");

const trade = async () => {
  const result = await store.dispatch("map/exchangeAtMarket", {
    marketId: marketId.value,
    groupId: groupId.value,
    fromKind: fromKind.value,
    toKind: toKind.value,
    amount: amount.value,
  });

  message.value = result?.error
    ? result.error
    : `Обмен выполнен: получено ${result.received} ${kindName(toKind.value).toLowerCase()}.`;
};
</script>

<style scoped lang="scss">
.market-dialog {
  position: fixed;
  inset: 0;
  z-index: 12000;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.58);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;

  &__card {
    position: relative;
    width: min(460px, 100%);
    padding: 28px;
    border: 1px solid #ba8c53;
    border-radius: 14px;
    background: linear-gradient(150deg, #332719, #1d1b18 60%);
    color: #eee5d8;
    box-shadow: 0 16px 48px rgba(0, 0, 0, 0.6);
  }

  h2 {
    margin: 0;
    color: #f0c77e;
    font-size: 24px;
  }

  &__owner {
    margin: 6px 0 20px;
    color: #b8aa96;
    font-size: 13px;
  }

  &__close {
    position: absolute;
    top: 10px;
    right: 12px;
    border: 0;
    background: transparent;
    color: #c9b99f;
    font-size: 25px;
    cursor: pointer;
  }

  &__fields {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: end;
    gap: 10px;

    label {
      display: flex;
      flex-direction: column;
      gap: 6px;
      color: #c9b99f;
      font-size: 12px;
    }

    select {
      min-width: 0;
      padding: 9px;
      border: 1px solid #66533b;
      border-radius: 7px;
      background: #171512;
      color: #f5eee4;
      font: inherit;
    }
  }

  &__arrow {
    padding-bottom: 8px;
    color: #f0c77e;
    font-size: 20px;
  }

  &__amounts,
  &__actions {
    display: flex;
    gap: 8px;
    margin-top: 16px;
  }

  &__amounts button,
  &__trade,
  &__cancel {
    flex: 1;
    padding: 9px 12px;
    border: 1px solid #66533b;
    border-radius: 7px;
    background: #28221a;
    color: #eee5d8;
    font: inherit;
    cursor: pointer;
  }

  &__amount--active {
    border-color: #e2b569 !important;
    background: #594226 !important;
  }

  &__summary {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 16px;
    padding: 12px;
    border-radius: 8px;
    background: rgba(0, 0, 0, 0.2);
    font-size: 13px;

    span,
    small {
      color: #b8aa96;
    }

    strong {
      color: #f2d89f;
      font-size: 16px;
    }
  }

  &__message {
    margin: 12px 0 0;
    color: #b9d8b8;
    font-size: 13px;
  }

  &__trade {
    border-color: #bd8a43;
    background: #805c2b;
    font-weight: 600;

    &:disabled {
      cursor: not-allowed;
      opacity: 0.5;
    }
  }
}
</style>
