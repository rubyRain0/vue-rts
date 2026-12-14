export const GRID_STEP = 48;
export const ISO_ROTATION_DEG = 45;
export const ISO_SCALE_Y = 0.5;

// Размер карты задаётся при создании сценария в редакторе: N секций на сторону.
// Секция — одна клетка местности размером GRID_STEP, карта всегда квадратная.
// Текущий размер мира живёт в utils/worldConfig.js
export const DEFAULT_MAP_TILES = 30;
export const MIN_MAP_TILES = 12;
export const MAX_MAP_TILES = 48;

// Типы местности
export const TERRAIN_TYPES = {
  LAND: 'land',
  WATER: 'water'
};

// Символы местности для хранения карты в сценарии: строка символов на ряд
export const TERRAIN_CHARS = {
  [TERRAIN_TYPES.LAND]: 'g',
  [TERRAIN_TYPES.WATER]: 'w',
};

export const TERRAIN_BY_CHAR = {
  g: TERRAIN_TYPES.LAND,
  w: TERRAIN_TYPES.WATER,
};

export const MOVEMENT_TYPES = {
  LAND: 'land',
  WATER: 'water',
};
// Цвета местности
export const TERRAIN_COLORS = {
  land: '#668b45',
  water: '#397da5'
};

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 5;
export const DEFAULT_ZOOM = 1.6;
export const CAMERA_SPEED = 1650;


export const UNIT_RADIUS = 11.5;
export const ATTACK_RANGE = UNIT_RADIUS * 2 + 12;
// Добыча: с какой дистанции рабочий достаёт объект ресурсов и склад
export const GATHER_RANGE = ATTACK_RANGE;
export const UNIT_SPEED = 150;
export const EDGE_PADDING = 8;

// Палитра наций: редактор карт выбирает от двух до пяти наций,
// подписи и цвета редактируются уже в самой карте.
export const GROUP_LIST = [
  { id: "group1", label: "Белый Дозор", color: "#e0e0e0" },
  { id: "group2", label: "Багровый Легион", color: "#c0635a" },
  { id: "group3", label: "Лазурный Союз", color: "#5a8ec0" },
  { id: "group4", label: "Аметистовый Орден", color: "#a87fc0" },
  { id: "group5", label: "Янтарное Княжество", color: "#e0913f" },
];

// Безопасный доступ к группе: неизвестный id даёт нейтральный вид
export const groupById = (id) =>
  GROUP_LIST.find((g) => g.id === id) || GROUP_LIST[0];

// Характеристики юнита: здоровье, сила, скорость, скорость атаки (ударов в секунду).
// cost - цена юнита: руда (снаряжение) и золото (жалование). Пустая цена - бесплатно.
export const UNIT_STATS = {
  hp: 100,
  strength: 10,
  speed: UNIT_SPEED,
  attackSpeed: 1,
};

export const UNIT_TYPES = {
  SWORDSMAN: {
    type: 'swordsman',
    label: 'Мечник',
    hp: 120,
    strength: 20,
    speed: UNIT_SPEED,
    attackSpeed: 1,
    cost: { ore: 10, gold: 2 },
  },

  ARCHER: {
    type: 'archer',
    label: 'Лучник',
    hp: 80,
    strength: 12,
    speed: UNIT_SPEED,
    attackSpeed: 0.7,
    attackRange: GRID_STEP * 3,
    cost: { ore: 8, gold: 5 },
  },

  HEAVY: {
    type: 'heavy',
    label: 'Тяжёлый боец',
    hp: 200,
    strength: 40,
    speed: UNIT_SPEED,
    attackSpeed: 0.5,
    cost: { ore: 15, gold: 10 },
  },

  // Добытчик: слабый боец, который работает на объектах с ресурсами.
  // gatherRate — сколько единиц ресурса добывает за секунду,
  // carryCapacity — сколько единиц уносит за один рейс на склад.
  WORKER: {
    type: 'worker',
    label: 'Рабочий',
    gatherer: true,
    hp: 60,
    strength: 5,
    speed: UNIT_SPEED,
    attackSpeed: 1,
    gatherRate: 1,
    carryCapacity: 10,
    cost: { ore: 5, gold: 1 },
  },
};

// Здания квадратные NxN: size — сторона в клетках сетки, hp — очки жизни.
// Корабль - прямоугольный: width и height в клетках сетки.
// Склад: storage - флаг для добычи, capacity - сколько единиц ресурсов вмещает.
// cost - цена постройки: дерево и камень (материалы).
export const BUILDING_TYPES = [
  {
    type: "house",
    label: "Дом",
    size: 1,
    hp: 200,
    terrain: TERRAIN_TYPES.LAND,
    cost: { wood: 30 },
  },
  {
    type: "barrack",
    label: "Казарма",
    size: 2,
    hp: 400,
    terrain: TERRAIN_TYPES.LAND,
    cost: { wood: 50, stone: 25 },
  },
  {
    type: "fort",
    label: "Крепость",
    size: 3,
    hp: 800,
    terrain: TERRAIN_TYPES.LAND,
    cost: { wood: 100, stone: 60 },
  },
  {
    type: "ship",
    label: "Корабль",
    width: 1,
    height: 2,
    hp: 500,
    terrain: TERRAIN_TYPES.WATER,
    cost: { wood: 60 },
  },
  {
    type: "storage",
    label: "Склад",
    size: 2,
    hp: 300,
    terrain: TERRAIN_TYPES.LAND,
    storage: true,
    capacity: 500,
    cost: { wood: 40, stone: 20 },
  },
];

// Виды ресурсов: id - ключ запаса на складе, label - название ресурса,
// color - цвет метки груза в руках рабочего
export const RESOURCE_KINDS = [
  { id: "wood", label: "Дерево", color: "#8d5a2b" },
  { id: "stone", label: "Камень", color: "#9aa3a8" },
  { id: "ore", label: "Руда", color: "#cf6a3c" },
  { id: "gold", label: "Золото", color: "#d9b23c" },
];

// Нейтральная рыночная лавка не принадлежит ни одной нации.
export const MARKET_DEFINITION = {
  type: "market",
  label: "Рынок",
  size: 2,
  terrain: TERRAIN_TYPES.LAND,
};

// Объекты с ресурсами на карте: лес, камень, руда, золото.
// amount - сколько единиц ресурса можно добыть из объекта,
// size - сторона в клетках сетки, yields - какой ресурс попадает на склад.
export const RESOURCE_TYPES = [
  {
    type: "wood",
    label: "Лес",
    yields: "wood",
    amount: 300,
    size: 2,
    terrain: TERRAIN_TYPES.LAND,
  },
  {
    type: "stone",
    label: "Камень",
    yields: "stone",
    amount: 200,
    size: 1,
    terrain: TERRAIN_TYPES.LAND,
  },
  {
    type: "ore",
    label: "Руда",
    yields: "ore",
    amount: 150,
    size: 1,
    terrain: TERRAIN_TYPES.LAND,
  },
  {
    type: "gold",
    label: "Золото",
    yields: "gold",
    amount: 100,
    size: 1,
    terrain: TERRAIN_TYPES.LAND,
  },
];

// Безопасный доступ к описанию объекта ресурсов и виду ресурса
export const resourceTypeById = (type) =>
  RESOURCE_TYPES.find((item) => item.type === type) || null;
export const resourceKindById = (id) =>
  RESOURCE_KINDS.find((item) => item.id === id) || RESOURCE_KINDS[0];

// Полоска здоровья: толщина на экране и отступ над объектом.
export const HEALTH_BAR = {
  height: 6,
  unitWidth: 34,
  unitOffset: 25,
  buildingOffset: 16,
  // Сколько миллисекунд полоска видна после полученного урона
  damageVisibleMs: 3000,
};

// Иконка здания в панели стройки: пикселей на клетку
export const BUILD_ICON_TILE = 12;

// Типы событий, накопленных за кадр
export const EVENT_TYPE = {
  SELECT_UNITS: "SELECT_UNITS",
  MOVE_UNITS: "MOVE_UNITS",
  ATTACK_TARGET: "ATTACK_TARGET",
  ZOOM_CAMERA: "ZOOM_CAMERA",
  BUILD_BUILDING: "BUILD_BUILDING",
  SELECT_BUILDING: "SELECT_BUILDING",
  SELECT_RESOURCE: "SELECT_RESOURCE",
  SELECT_MARKET: "SELECT_MARKET",
  SPAWN_UNIT: "SPAWN_UNIT",
  GATHER_RESOURCE: "GATHER_RESOURCE",
  MARKET_TARGET: "MARKET_TARGET",
};

// Слои отрисовки
export const Z_INDEX = {
  SELECTION_RECT: 50,
  CONTROLS_PANEL: 100,
  BUILD_PANEL: 100,
  STATS_PANEL: 100,
  HEALTH_BAR: 20,
  GHOST: 10,
};

// Зум: шаг колеса и предела
export const ZOOM_STEP = 1.15;

// Порог в пикселях, после которого зажатая ЛКМ считается перетаскиванием
export const DRAG_THRESHOLD = 4;
