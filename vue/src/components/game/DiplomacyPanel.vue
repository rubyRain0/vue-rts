<template>
  <section class="diplomacy-panel" @mousedown.stop @wheel.stop @contextmenu.stop>
    <div class="diplomacy-panel__title">Дипломатия</div>

    <label class="diplomacy-panel__field">
      <span>Нация</span>
      <select v-model="targetId" class="diplomacy-panel__select">
        <option v-for="nation in opponents" :key="nation.id" :value="nation.id">
          {{ nation.label }}
        </option>
      </select>
    </label>

    <template v-if="target">
      <div class="diplomacy-panel__row">
        <span>Отношения</span>
        <strong>{{ relationLabel }}</strong>
      </div>
      <div class="diplomacy-panel__row">
        <span>Сила {{ activeNation.label }}</span>
        <strong>{{ activeStrength }}</strong>
      </div>
      <div class="diplomacy-panel__row">
        <span>Сила {{ target.label }}</span>
        <strong>{{ targetStrength }}</strong>
      </div>

      <div class="diplomacy-panel__actions">
        <button
          class="diplomacy-panel__button diplomacy-panel__button--ally"
          :disabled="relation === 'ally' || hasOutgoingProposal"
          @click="proposeAlliance"
        >
          {{ hasOutgoingProposal ? "Предложение отправлено" : "Предложить союз" }}
        </button>
        <button
          class="diplomacy-panel__button diplomacy-panel__button--enemy"
          :disabled="!canDeclareRivalry"
          :title="cannotBreakAllianceHint"
          @click="declareRivalry"
        >
          {{ relation === "ally" ? "Расторгнуть союз" : "Уже враги" }}
        </button>
      </div>

      <p v-if="message" class="diplomacy-panel__message">{{ message }}</p>
      <p
        v-else-if="relation === 'ally' && !canDeclareRivalry"
        class="diplomacy-panel__hint"
      >
        Расторгнуть союз может только нация с равной или большей силой.
      </p>
      <p v-else-if="hasOutgoingProposal" class="diplomacy-panel__hint">
        Переключитесь на {{ target.label }}, чтобы увидеть ответ.
      </p>
    </template>
    <p v-else class="diplomacy-panel__hint">Нет других наций.</p>

    <Teleport to="body">
      <div v-if="incomingProposal" class="diplomacy-dialog">
        <div
          class="diplomacy-dialog__card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="alliance-dialog-title"
        >
          <h2 id="alliance-dialog-title">Предложение союза</h2>
          <p v-if="mustAcceptProposal">
            Нация {{ proposerName }} предлагает заключить союз. Вы слабее
            отправителя и не можете отклонить предложение.
          </p>
          <p v-else>
            Нация {{ proposerName }} предлагает заключить союз. Вы можете
            принять или отклонить предложение.
          </p>
          <div class="diplomacy-dialog__actions">
            <button
              class="diplomacy-panel__button diplomacy-panel__button--ally"
              @click="respondToProposal(true)"
            >
              {{ mustAcceptProposal ? "Заключить союз" : "Принять" }}
            </button>
            <button
              v-if="!mustAcceptProposal"
              class="diplomacy-panel__button diplomacy-panel__button--enemy"
              @click="respondToProposal(false)"
            >
              Отклонить
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="allianceNotification && !incomingProposal"
        class="diplomacy-dialog"
      >
        <div
          class="diplomacy-dialog__card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="alliance-notice-title"
        >
          <h2 id="alliance-notice-title">Союз заключён</h2>
          <p>
            С нацией {{ strongerNationName }} заключён союз. Её боевая сила
            выше силы вашей нации.
          </p>
          <div class="diplomacy-dialog__actions">
            <button
              class="diplomacy-panel__button diplomacy-panel__button--ally"
              @click="dismissAllianceNotification"
            >
              Понятно
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<script setup>
import { computed, ref, watch } from "vue";
import { useStore } from "vuex";

const store = useStore();
const targetId = ref("");
const message = ref("");

const activeNationId = computed(() => store.state.game.buildGroup);
const groups = computed(() => store.getters["map/getGroups"]);
const activeNation = computed(
  () => store.getters["map/groupInfo"](activeNationId.value),
);
const opponents = computed(() =>
  groups.value.filter((nation) => nation.id !== activeNationId.value),
);
const target = computed(
  () => opponents.value.find((nation) => nation.id === targetId.value) ?? null,
);

watch(
  opponents,
  (list) => {
    if (!list.some((nation) => nation.id === targetId.value)) {
      targetId.value = list[0]?.id ?? "";
    }
    message.value = "";
  },
  { immediate: true },
);

const relation = computed(() =>
  target.value
    ? store.getters["map/getRelation"](activeNationId.value, target.value.id)
    : "enemy",
);
const relationLabel = computed(() =>
  relation.value === "ally" ? "Союзники" : "Враги",
);
const activeStrength = computed(() =>
  store.getters["map/getNationStrength"](activeNationId.value),
);
const targetStrength = computed(() =>
  target.value
    ? store.getters["map/getNationStrength"](target.value.id)
    : 0,
);
const pendingProposals = computed(
  () => store.state.game.pendingAllianceProposals,
);
const hasOutgoingProposal = computed(() =>
  pendingProposals.value.some(
    (proposal) =>
      proposal.from === activeNationId.value && proposal.to === target.value?.id,
  ),
);
const incomingProposal = computed(() =>
  pendingProposals.value.find(
    (proposal) => proposal.to === activeNationId.value,
  ),
);
const allianceNotification = computed(() =>
  store.state.game.allianceNotifications.find(
    (notification) => notification.weakerId === activeNationId.value,
  ),
);
const strongerNationName = computed(
  () =>
    store.getters["map/groupInfo"](allianceNotification.value?.strongerId)
      ?.label ?? "неизвестной нацией",
);
const proposerName = computed(
  () =>
    store.getters["map/groupInfo"](incomingProposal.value?.from)?.label ?? "неизвестная",
);
const proposerStrength = computed(() =>
  incomingProposal.value
    ? store.getters["map/getNationStrength"](incomingProposal.value.from)
    : 0,
);
const mustAcceptProposal = computed(
  () => Boolean(incomingProposal.value) && activeStrength.value < proposerStrength.value,
);
const canDeclareRivalry = computed(
  () =>
    Boolean(target.value) &&
    relation.value === "ally" &&
    activeStrength.value >= targetStrength.value,
);
const cannotBreakAllianceHint = computed(() =>
  relation.value === "ally" && !canDeclareRivalry.value
    ? "Недостаточно силы, чтобы расторгнуть союз"
    : "",
);

const proposeAlliance = async () => {
  if (!target.value) return;

  message.value = "";
  const result = await store.dispatch("map/proposeAlliance", {
    from: activeNationId.value,
    to: target.value.id,
  });

  if (result?.automatic) {
    message.value = `${target.value.label} слабее и автоматически приняла союз.`;
  } else if (result?.pending) {
    message.value = `Предложение отправлено нации «${target.value.label}».`;
  }
};

const declareRivalry = async () => {
  if (!target.value) return;

  const changed = await store.dispatch("map/declareRivalry", {
    from: activeNationId.value,
    to: target.value.id,
  });

  if (changed) message.value = `Союз с нацией «${target.value.label}» расторгнут.`;
};

const respondToProposal = async (accept) => {
  const proposal = incomingProposal.value;
  if (!proposal) return;

  await store.dispatch("map/respondToAlliance", {
    ...proposal,
    accept,
  });
};

const dismissAllianceNotification = () => {
  if (!allianceNotification.value) return;

  store.commit(
    "game/REMOVE_ALLIANCE_NOTIFICATION",
    allianceNotification.value.id,
  );
};
</script>

<style scoped lang="scss">
.diplomacy-panel {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid #3a3a3a;
  font-size: 13px;

  &__title {
    margin-bottom: 8px;
    color: #a0d0ff;
    font-weight: 600;
  }

  &__field,
  &__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 7px;
  }

  &__select {
    min-width: 0;
    flex: 1;
    padding: 5px 7px;
    border: 1px solid #4a4a4a;
    border-radius: 5px;
    background: #161616;
    color: #eee;
    font: inherit;
  }

  &__row span,
  &__hint {
    color: #aaa;
  }

  &__actions {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 9px;
  }

  &__button {
    padding: 7px 9px;
    border: 1px solid #555;
    border-radius: 6px;
    background: #252525;
    color: #eee;
    font: inherit;
    cursor: pointer;

    &:disabled {
      cursor: not-allowed;
      opacity: 0.55;
    }

    &--ally:not(:disabled) {
      border-color: #527d5b;
      background: #23392a;
    }

    &--enemy:not(:disabled) {
      border-color: #81504b;
      background: #3a2523;
    }
  }

  &__message,
  &__hint {
    margin: 8px 0 0;
    font-size: 11px;
    line-height: 1.4;
  }

  &__message {
    color: #c8dfc7;
  }
}

.diplomacy-dialog {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: grid;
  place-items: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.55);

  &__card {
    width: min(420px, 100%);
    padding: 24px;
    border: 1px solid #6b9bc8;
    border-radius: 12px;
    background: #202020;
    color: #eee;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);

    h2 {
      margin: 0 0 12px;
      color: #a0d0ff;
      font-size: 20px;
    }

    p {
      margin: 0;
      line-height: 1.5;
    }
  }

  &__actions {
    display: flex;
    gap: 8px;
    margin-top: 20px;

    .diplomacy-panel__button {
      flex: 1;
    }
  }
}
</style>
