import { GROUP_LIST, MOVEMENT_TYPES } from '@/config/game';
import { LAKE_TERRAIN } from '@/config/terrain';

/**
 * Встроенные сценарии. Формат тот же, что у карт из редактора:
 * квадратная карта `tiles`x`tiles` секций, местность рядами,
 * фракции со стартовыми ресурсами и объекты в клетках карты.
 */

const LAND = MOVEMENT_TYPES.LAND;
const WATER = MOVEMENT_TYPES.WATER;

// Фракция сценария: подпись и цвет из стандартного набора,
// resources — стартовые ресурсы, которые при загрузке лягут в её склады
const faction = (id, resources = {}) => {
  const preset = GROUP_LIST.find((group) => group.id === id) ?? GROUP_LIST[0];

  return { id: preset.id, label: preset.label, color: preset.color, resources };
};

// Юнит сценария: координаты в клетках карты
const unit = (x, y, group, type = 'swordsman', movementType = LAND) => ({
  x,
  y,
  group,
  type,
  movementType,
});

const building = (type, x, y, group, orientation = 'vertical') => ({
  type,
  x,
  y,
  group,
  orientation,
});

const resource = (type, x, y) => ({ type, x, y });
const market = (x, y) => ({ x, y });

// Стартовый запас фракции: помещается в один склад (500 единиц)
const START_STOCK = { wood: 200, stone: 120, ore: 60, gold: 20 };

export const SCENARIOS = [
  {
    id: "three_factions",
    name: "Столкновение трёх наций",
    tiles: 30,
    terrain: LAKE_TERRAIN,
    groups: [
      faction("group1", START_STOCK),
      faction("group2", START_STOCK),
      faction("group3", START_STOCK),
    ],

    units: [
      // Белая группа
      unit(-8, -10, "group1"),
      unit(-7, -10, "group1", "archer"),
      unit(-8, -9, "group1", "heavy"),
      unit(-6, -11, "group1", "worker"),
      unit(-5, -11, "group1", "worker"),
      unit(-3, -6, "group1", "swordsman", WATER),

      // Красная группа
      unit(8, -12, "group2"),
      unit(9, -12, "group2", "archer"),
      unit(9, -11, "group2", "heavy"),
      unit(7, -12, "group2", "worker"),
      unit(7, -11, "group2", "worker"),
      unit(6, -5, "group2", "swordsman", WATER),

      // Синяя группа
      unit(-8, 8, "group3"),
      unit(-7, 8, "group3", "archer"),
      unit(-8, 9, "group3", "heavy"),
      unit(-6, 8, "group3", "worker"),
      unit(-6, 9, "group3", "worker"),
      unit(-5, 5, "group3", "swordsman", WATER),
    ],

    buildings: [
      // Белая группа
      building("barrack", -11, -13, "group1"),
      building("house", -9, -13, "group1"),
      building("storage", -7, -14, "group1"),
      building("ship", -6, -5, "group1", "horizontal"),

      // Красная группа
      building("barrack", 11, -13, "group2"),
      building("house", 11, -10, "group2"),
      building("storage", 10, -8, "group2"),
      building("ship", 6, -4, "group2"),

      // Синяя группа
      building("barrack", -13, 11, "group3"),
      building("fort", -10, 11, "group3"),
      building("storage", -11, 8, "group3"),
      building("ship", -4, 5, "group3", "horizontal"),
    ],

    // Объекты с ресурсами: лес, камень, руда и золото у каждой базы
    resources: [
      resource("wood", -4, -14),
      resource("stone", -11, -10),
      resource("ore", -12, -8),
      resource("gold", -9, -8),

      resource("wood", 4, -13),
      resource("stone", 5, -10),
      resource("ore", 8, -14),
      resource("gold", 13, -9),

      resource("wood", -14, 7),
      resource("stone", -6, 13),
      resource("ore", -3, 9),
      resource("gold", 0, 10),
    ],
    markets: [market(3, 10)],
  },

  {
    id: "two_factions",
    name: "Противостояние",
    tiles: 30,
    terrain: LAKE_TERRAIN,
    groups: [faction("group1", START_STOCK), faction("group2", START_STOCK)],

    units: [
      unit(-9, 9, "group1"),
      unit(-8, 9, "group1", "archer"),
      unit(-9, 10, "group1", "heavy"),
      unit(-8, 10, "group1", "archer"),
      unit(-7, 10, "group1"),
      unit(-6, 11, "group1", "worker"),
      unit(-5, 11, "group1", "worker"),
      unit(-4, 2, "group1", "swordsman", WATER),

      unit(9, -9, "group2"),
      unit(8, -9, "group2", "archer"),
      unit(9, -10, "group2", "heavy"),
      unit(8, -10, "group2", "archer"),
      unit(7, -10, "group2"),
      unit(5, -11, "group2", "worker"),
      unit(4, -11, "group2", "worker"),
      unit(4, -2, "group2", "swordsman", WATER),
    ],

    buildings: [
      building("barrack", -13, 11, "group1"),
      building("house", -12, 9, "group1"),
      building("fort", -10, 11, "group1"),
      building("storage", -4, 11, "group1"),
      building("ship", -6, 0, "group1"),

      building("barrack", 11, -13, "group2"),
      building("house", 11, -10, "group2"),
      building("fort", 7, -14, "group2"),
      building("storage", 4, -14, "group2"),
      building("ship", 5, -2, "group2"),
    ],

    // Объекты с ресурсами: лес, камень, руда и золото у каждой базы
    resources: [
      resource("wood", -6, 8),
      resource("stone", -6, 12),
      resource("ore", -1, 11),
      resource("gold", -12, 6),

      resource("wood", 1, -14),
      resource("stone", 12, -6),
      resource("ore", 3, -9),
      resource("gold", 12, -3),
    ],
    markets: [market(3, 10)],
  },
];

