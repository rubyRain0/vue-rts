<template>
  <EditorViewport v-if="mode === 'editor'" />
  <GameViewport v-else />
</template>

<script setup>
import { computed } from 'vue';
import { useStore } from 'vuex';
import GameViewport from '@/components/game/GameViewport.vue';
import EditorViewport from '@/components/editor/EditorViewport.vue';

const store = useStore();

const mode = computed(() => store.state.game.mode);
</script>

<style lang="scss">
html,
body {
  height: 100%;
  overflow: hidden;
  background: #000;
}
</style>