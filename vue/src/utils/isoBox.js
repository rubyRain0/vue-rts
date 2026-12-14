import { ISO_ROTATION_DEG, ISO_SCALE_Y } from "@/config/game";

const ISO_ANGLE = (ISO_ROTATION_DEG * Math.PI) / 180;

// Оси проекции повторяют преобразование GameWorld: rotate(45deg) + scaleY(0.5)
export const ISO_X = Math.cos(ISO_ANGLE);
export const ISO_Y = Math.sin(ISO_ANGLE) * ISO_SCALE_Y;

// Высота объёма по типу постройки: корабль почти плоский
export const BUILDING_DEPTH = {
  house: 24,
  barrack: 32,
  fort: 44,
  storage: 28,
  ship: 10,
};

const DEFAULT_BUILDING_DEPTH = 28;

export const buildingDepth = (type) =>
  BUILDING_DEPTH[type] ?? DEFAULT_BUILDING_DEPTH;

const hexToRgb = (hex) => {
  const value = String(hex ?? "#888888").replace("#", "");

  const full =
    value.length === 3
      ? value
          .split("")
          .map((char) => char + char)
          .join("")
      : value;

  const number = parseInt(full, 16);

  if (Number.isNaN(number)) {
    return { r: 136, g: 136, b: 136 };
  }

  return {
    r: (number >> 16) & 255,
    g: (number >> 8) & 255,
    b: number & 255,
  };
};

// Изменение яркости цвета: factor < 1 темнит, > 1 осветляет
export const shade = (hex, factor) => {
  const { r, g, b } = hexToRgb(hex);
  const amount = Math.max(0.3, Math.min(1.6, factor));

  const mix = (channel) => {
    if (amount >= 1) {
      const t = Math.min(1, amount - 1);
      return channel + (255 - channel) * t;
    }

    return channel * amount;
  };

  return `rgb(
    ${Math.round(mix(r))},
    ${Math.round(mix(g))},
    ${Math.round(mix(b))}
  )`;
};

// Проекция точки мира в экранные координаты спрайта (y направлена вверх)
const project = (x, z, y = 0) => ({
  x: (x - z) * ISO_X,
  y: (x + z) * ISO_Y - y,
});

const toPoints = (points) =>
  points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" ");

/**
 * Изометрический параллелепипед по пятну width × height и высоте depth.
 * Возвращает готовые точки для SVG, рамку выделения и размеры холста.
 * Холст симметричен относительно (0, 0) — центра пятна на земле.
 */
export const isoBoxGeometry = ({
  width,
  height,
  depth,
  color,
  marker = false,
}) => {
  const halfW = width / 2;
  const halfH = height / 2;

  // Углы основания в координатах мира: ближний к камере — первый
  const corners = [
    [halfW, halfH],
    [halfW, -halfH],
    [-halfW, -halfH],
    [-halfW, halfH],
  ];

  const base = corners.map(([x, z]) => project(x, z));
  const top = corners.map(([x, z]) => project(x, z, depth));

  // Камера смотрит со стороны положительных X и Z:
  // видимы правая грань (нормаль +x) и передняя (нормаль +z)
  const sideFaces = [
    {
      key: "right",
      points: toPoints([base[0], base[1], top[1], top[0]]),
      fill: shade(color, 0.8),
    },
    {
      key: "front",
      points: toPoints([base[3], base[0], top[0], top[3]]),
      fill: shade(color, 0.62),
    },
  ];

  // Внутренняя площадка верхней грани — маркер склада
  const markerScale = 0.5;
  const markerPoints = marker
    ? toPoints(
        corners.map(([x, z]) =>
          project(x * markerScale, z * markerScale, depth),
        ),
      )
    : null;

  const padding = 6;
  const points = [...base, ...top];
  const halfWidth = Math.max(...points.map((point) => Math.abs(point.x))) + padding;
  const halfHeight =
    Math.max(...points.map((point) => Math.abs(point.y))) + padding;

  return {
    width: halfWidth * 2,
    height: halfHeight * 2,
    viewBox: `${-halfWidth} ${-halfHeight} ${halfWidth * 2} ${halfHeight * 2}`,
    sideFaces,
    topPoints: toPoints([top[0], top[1], top[2], top[3]]),
    markerPoints,
    topFill: shade(color, 1.22),
    hit: {
      x: -halfWidth,
      y: -halfHeight,
      width: halfWidth * 2,
      height: halfHeight * 2,
    },
  };
};
