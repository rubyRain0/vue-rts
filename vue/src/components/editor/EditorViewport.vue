<template>
  <div
    ref="viewportRef"
    class="editor-viewport"
    @contextmenu.prevent="onRightClick"
    @wheel.prevent="onWheel"
    @mousedown="onMouseDown"
    @mousemove="onMouseMove"
    @mouseup="onMouseUp"
    @mouseleave="onMouseUp"
  >
    <GameWorld :preview="preview" />

    <EditorPalette />
    <EditorSidebar @play="play" @exit="exit" />

    <div v-if="!scenario" class="editor-viewport__overlay">
      <EditorStartDialog @create="create" @cancel="exit" />
    </div>

    <div class="editor-viewport__topbar">
      <span class="editor-viewport__title">
        {{ scenario ? `Редактор: ${scenario.name}` : "Редактор карты" }}
      </span>
      <span class="editor-viewport__hint">{{ hint }}</span>
      <span class="editor-viewport__hint editor-viewport__hint--dim">
        WASD / стрелки — камера · колесо — зум
      </span>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useStore } from "vuex";
import GameWorld from "@/components/game/GameWorld.vue";
import EditorPalette from "./EditorPalette.vue";
import EditorSidebar from "./EditorSidebar.vue";
import EditorStartDialog from "./EditorStartDialog.vue";
import { useGameLoop } from "@/composables/useGameLoop";
import { scenarioFromMap } from "@/utils/scenario";

const store = useStore();
const viewportRef = ref(null);

const scenario = computed(() => store.state.editor.scenario);
const tool = computed(() => store.state.editor.tool);
const cursorWorld = computed(() => store.getters["game/getCursorWorld"]);

// Кисть местности рисует, пока зажата ЛКМ
let painting = false;

// Превью постановки под курсором считается в сторе редактора:
// одна логика для рамки на экране и для самой постановки
const preview = computed(() =>
  scenario.value
    ? store.getters["editor/placement"](cursorWorld.value)
    : null,
);

const HINTS = {
  terrain: "ЛКМ — рисовать местность, ПКМ — удалить объект",
  unit: "ЛКМ — поставить юнита, ПКМ — удалить объект",
  building: "ЛКМ — поставить здание, ПКМ — удалить объект",
  resource: "ЛКМ — поставить ресурс, ПКМ — удалить объект",
  erase: "ЛКМ — удалить объект, пустая клетка станет сушей",
};

const hint = computed(() =>
  scenario.value ? HINTS[tool.value] ?? "" : "",
);

const getScreenPoint = (event) => {
  const rect = viewportRef.value.getBoundingClientRect();

  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
};

const getGameKey = (event) =>
  event.code.startsWith("Key") ? event.code.slice(3).toLowerCase() : event.key;

const onKeyDown = (event) => {
  store.dispatch("events/keyDown", getGameKey(event));
};

const onKeyUp = (event) => {
  store.dispatch("events/keyUp", getGameKey(event));
};

const onMouseDown = (event) => {
  if (event.button !== 0 || !scenario.value) return;

  const point = getScreenPoint(event);
  store.dispatch("events/updateCursor", point);

  const world = store.getters["game/getWorldByScreen"](point);

  if (tool.value === "terrain") {
    painting = true;
    store.dispatch("editor/paintTerrain", { world });
    return;
  }

  if (tool.value === "erase") {
    store.dispatch("editor/eraseObject", { world });
    return;
  }

  store.dispatch("editor/placeObject", { world });
};

const onMouseMove = (event) => {
  const point = getScreenPoint(event);
  store.dispatch("events/updateCursor", point);

  if (!painting) return;

  store.dispatch("editor/paintTerrain", {
    world: store.getters["game/getWorldByScreen"](point),
  });
};

const onMouseUp = () => {
  if (!painting) return;

  painting = false;
  store.dispatch("editor/endPaint");
};

// ПКМ в редакторе удаляет объект под курсором
const onRightClick = (event) => {
  if (!scenario.value) return;

  const point = getScreenPoint(event);

  store.dispatch("editor/eraseObject", {
    world: store.getters["game/getWorldByScreen"](point),
  });
};

const onWheel = (event) => {
  store.dispatch("events/wheel", {
    cursor: getScreenPoint(event),
    deltaY: event.deltaY,
  });
};

// Новая карта: размер и число фракций приходят из стартового диалога
const create = (form) => {
  store.dispatch("editor/createScenario", form);
};

// Запуск карты: она сохраняется, режим переключается на игру,
// и вьюпорт игры стартует этот сценарий сразу
const play = () => {
  const { editor, map } = store.state;

  if (!editor.scenario) return;

  store.dispatch("editor/saveScenario");
  store.dispatch(
    "game/setPendingScenario",
    scenarioFromMap(map, editor.scenario),
  );
  store.dispatch("game/setMode", "play");
};

const exit = () => {
  store.dispatch("game/setMode", "play");
};

const updateViewport = () => {
  const rect = viewportRef.value.getBoundingClientRect();

  store.dispatch("game/setViewport", {
    width: rect.width,
    height: rect.height,
  });
};

useGameLoop((dt) => {
  store.dispatch("frame/run", dt);
});

onMounted(() => {
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("resize", updateViewport);
  updateViewport();
  store.dispatch("editor/refreshSaved");
});

onUnmounted(() => {
  window.removeEventListener("keydown", onKeyDown);
  window.removeEventListener("keyup", onKeyUp);
  window.removeEventListener("resize", updateViewport);
});
</script>

<style scoped lang="scss">
.editor-viewport {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #c0c0c0;
  user-select: none;
  cursor: crosshair;
  font-family:
    -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;

  &__topbar {
    position: absolute;
    top: 16px;
    left: 16px;
    right: 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1vw;
    padding: 12px 16px;
    background: rgba(15, 15, 15, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 10px;
    color: #e8e8e8;
    z-index: 100;
    pointer-events: none;
  }

  &__title {
    font-size: 17px;
    font-weight: 600;
  }

  &__hint {
    font-size: 13px;
    color: #9fc4e8;
    white-space: nowrap;

    &--dim {
      color: #8a8a8a;
      font-size: 12px;
    }
  }

  &__overlay {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.62);
    z-index: 200;
  }
}
</style>
