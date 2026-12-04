// Спрайты объектов с ресурсами: все SVG из src/assets/resources.
// Имя файла задаёт тип и стадию истощения:
//   src/assets/resources/wood/full.svg  -> тип wood, стадия full
//   src/assets/resources/wood.svg       -> тип wood, для всех стадий
// Стадии: full (остаток > 2/3), half (> 1/3), low (меньше 1/3).
const SPRITE_MODULES = import.meta.glob("/src/assets/resources/**/*.svg", {
  eager: true,
  query: "?url",
  import: "default",
});

// Имена файлов, которые не совпадают с типами ресурсов:
// trees.svg -> wood, stone-pile.svg -> stone и т.д.
const FILE_ALIASES = {
  trees: "wood",
  "stone-pile": "stone",
  "ore-pile": "ore",
  "gold-pile": "gold",
};

const typeOf = (name) => FILE_ALIASES[name] ?? name;

// { wood: { full: url, low: url }, stone: { full: url }, ... }
export const RESOURCE_SPRITE_FILES = Object.entries(SPRITE_MODULES).reduce(
  (map, [path, url]) => {
    const fileName = path
      .slice(path.lastIndexOf("/") + 1)
      .replace(/\.[^.]+$/, "");
    const parts = path.split("/");
    const folder = parts[parts.length - 2];
    const hasFolder = folder !== "resources";
    const type = typeOf(hasFolder ? folder : fileName);
    const stage = hasFolder ? fileName : "full";

    map[type] = { ...(map[type] ?? {}), [stage]: url };

    return map;
  },
  {},
);

// Стадии истощения объекта
export const RESOURCE_STAGE = {
  FULL: "full",
  HALF: "half",
  LOW: "low",
};

export const resourceStage = (ratio) => {
  if (ratio > 2 / 3) return RESOURCE_STAGE.FULL;
  if (ratio > 1 / 3) return RESOURCE_STAGE.HALF;

  return RESOURCE_STAGE.LOW;
};

// Истощение без готовых стадий: спрайт «садится» к земле и бледнеет
// по мере выработки. scale — на сколько уменьшается к нулю остатка,
// desaturate и darken — насколько теряются цвет и яркость.
export const RESOURCE_DEPLETION = {
  scale: 0.22,
  desaturate: 0.45,
  darken: 0.15,
};

// Настройки спрайта по типу:
// scale - ширина холста спрайта в долях пятна объекта (1 - ровно по клетке),
// anchorY - доля высоты холста, которая ставится в центр пятна, то есть земля
// под объектом (меньше значение - объект ниже, 0.01 = 1% высоты холста),
// deplete - насколько спрайт уменьшается к полной выработке (0 - не уменьшать),
// hit - область клика в долях холста (по границам рисунка), чтобы прозрачные
// поля вокруг рисунка не перехватывали клики.
export const RESOURCE_SPRITES = {
  wood: {
    scale: 2,
    anchorY: 0.56,
    // Лес редеет заметнее, чем куча камня или руды
    deplete: 0.32,
    hit: { top: 0.15, right: 0.14, bottom: 0.35, left: 0.14 },
  },
  stone: {
    scale: 1,
    anchorY: 0.68,
    hit: { top: 0.19, right: 0.09, bottom: 0.23, left: 0.1 },
  },
  ore: {
    scale: 1,
    anchorY: 0.68,
    hit: { top: 0.19, right: 0.09, bottom: 0.23, left: 0.1 },
  },
  gold: {
    scale: 1,
    anchorY: 0.68,
    hit: { top: 0.19, right: 0.09, bottom: 0.23, left: 0.1 },
  },
};
