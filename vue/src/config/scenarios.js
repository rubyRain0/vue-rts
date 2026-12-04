export const SCENARIOS = [
  {
    id: "three_factions",
    name: "Столкновение трёх групп",
    units: [
      // Белая группа
      [-8, -10, "group1", "land", "swordsman"],
      [-7, -10, "group1", "land", "archer"],
      [-8, -9, "group1", "land", "heavy"],
      [-6, -11, "group1", "land", "worker"],
      [-5, -11, "group1", "land", "worker"],
      [-3, -6, "group1", "water"],

      // Красная группа
      [8, -12, "group2", "land", "swordsman"],
      [9, -12, "group2", "land", "archer"],
      [9, -11, "group2", "land", "heavy"],
      [7, -12, "group2", "land", "worker"],
      [7, -11, "group2", "land", "worker"],
      [6, -5, "group2", "water"],

      // Синяя группа
      [-8, 8, "group3", "land", "swordsman"],
      [-7, 8, "group3", "land", "archer"],
      [-8, 9, "group3", "land", "heavy"],
      [-6, 8, "group3", "land", "worker"],
      [-6, 9, "group3", "land", "worker"],
      [-5, 5, "group3", "water"],
    ],

    buildings: [
      // Белая группа
      { type: "barrack", x: -11, y: -13, group: "group1" },
      { type: "house", x: -9, y: -13, group: "group1" },
      { type: "storage", x: -7, y: -14, group: "group1" },
      { type: "ship", x: -6, y: -5, group: "group1", orientation: "horizontal" },

      // Красная группа
      { type: "barrack", x: 11, y: -13, group: "group2" },
      { type: "house", x: 11, y: -10, group: "group2" },
      { type: "storage", x: 10, y: -8, group: "group2" },
      { type: "ship", x: 6, y: -4, group: "group2" },

      // Синяя группа
      { type: "barrack", x: -13, y: 11, group: "group3" },
      { type: "fort", x: -10, y: 11, group: "group3" },
      { type: "storage", x: -11, y: 8, group: "group3" },
      { type: "ship", x: -4, y: 5, group: "group3", orientation: "horizontal" },
    ],

    // Объекты с ресурсами: лес, камень, руда и золото у каждой базы
    resources: [
      { type: "wood", x: -4, y: -14 },
      { type: "stone", x: -11, y: -10 },
      { type: "ore", x: -12, y: -8 },
      { type: "gold", x: -9, y: -8 },

      { type: "wood", x: 4, y: -13 },
      { type: "stone", x: 5, y: -10 },
      { type: "ore", x: 8, y: -14 },
      { type: "gold", x: 13, y: -9 },

      { type: "wood", x: -14, y: 7 },
      { type: "stone", x: -6, y: 13 },
      { type: "ore", x: -3, y: 9 },
      { type: "gold", x: 0, y: 10 },
    ],
  },
  {
    id: "two_factions",
    name: "Противостояние",
    units: [
      [-9, 9, "group1", "land", "swordsman"],
      [-8, 9, "group1", "land", "archer"],
      [-9, 10, "group1", "land", "heavy"],
      [-8, 10, "group1", "land", "archer"],
      [-7, 10, "group1", "land", "swordsman"],
      [-6, 11, "group1", "land", "worker"],
      [-5, 11, "group1", "land", "worker"],
      [-4, 2, "group1", "water", "swordsman"],

      [9, -9, "group2", "land", "swordsman"],
      [8, -9, "group2", "land", "archer"],
      [9, -10, "group2", "land", "heavy"],
      [8, -10, "group2", "land", "archer"],
      [7, -10, "group2", "land", "swordsman"],
      [5, -11, "group2", "land", "worker"],
      [4, -11, "group2", "land", "worker"],
      [4, -2, "group2", "water", "swordsman"],
    ],
    buildings: [
      { type: "barrack", x: -13, y: 11, group: "group1" },
      { type: "house", x: -12, y: 9, group: "group1" },
      { type: "fort", x: -10, y: 11, group: "group1" },
      { type: "storage", x: -4, y: 11, group: "group1" },
      { type: "ship", x: -6, y: 0, group: "group1" },

      { type: "barrack", x: 11, y: -13, group: "group2" },
      { type: "house", x: 11, y: -10, group: "group2" },
      { type: "fort", x: 7, y: -14, group: "group2" },
      { type: "storage", x: 4, y: -14, group: "group2" },
      { type: "ship", x: 5, y: -2, group: "group2" },
    ],

    // Объекты с ресурсами: лес, камень, руда и золото у каждой базы
    resources: [
      { type: "wood", x: -6, y: 8 },
      { type: "stone", x: -6, y: 12 },
      { type: "ore", x: -1, y: 11 },
      { type: "gold", x: -12, y: 6 },

      { type: "wood", x: 1, y: -14 },
      { type: "stone", x: 12, y: -6 },
      { type: "ore", x: 3, y: -9 },
      { type: "gold", x: 12, y: -3 },
    ],
  },
];
