import { computed, ref } from 'vue';
import {
  DEFAULT_MAP_TILES,
  GRID_STEP,
  MAX_MAP_TILES,
  MIN_MAP_TILES,
} from '@/config/game';

/**
 * Размер мира. Карта квадратная: `mapTiles` секций на сторону,
 * секция — одна клетка местности размером GRID_STEP.
 *
 * Размер задаётся при создании сценария и живёт до загрузки следующего,
 * поэтому это единственный источник истины: клетки местности, сетка поиска
 * пути и границы мира читают его отсюда, а не из констант конфигурации.
 */
export const mapTiles = ref(DEFAULT_MAP_TILES);

/**
 * Счётчик правок местности. Растёт при каждой заливке клеток:
 * по нему перерисовывается вода и сбрасывается кэш поиска пути.
 */
export const terrainVersion = ref(0);

export const clampMapTiles = (value) => {
  const tiles = Number(value);

  if (!Number.isFinite(tiles)) return DEFAULT_MAP_TILES;

  return Math.max(MIN_MAP_TILES, Math.min(MAX_MAP_TILES, Math.round(tiles)));
};

export const getMapTiles = () => mapTiles.value;
export const getMapSize = () => mapTiles.value * GRID_STEP;

export const setMapTiles = (value) => {
  mapTiles.value = clampMapTiles(value);
};

export const bumpTerrain = () => {
  terrainVersion.value += 1;
};

// Реактивные размеры для компонентов отрисовки
export const useWorldSize = () => {
  const mapSize = computed(() => mapTiles.value * GRID_STEP);
  const worldLeft = computed(() => -mapSize.value / 2);

  return { mapTiles, mapSize, worldLeft, terrainVersion };
};
