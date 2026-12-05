import { RESOURCE_KINDS } from "@/config/game";

// Формы названий ресурсов для подписей: [одна единица, 2-4, 5 и больше]
const RESOURCE_FORMS = {
  wood: ["дерево", "дерева", "дерева"],
  stone: ["камень", "камня", "камня"],
  ore: ["руда", "руды", "руды"],
  gold: ["золото", "золота", "золота"],
};

const pluralForm = (amount) => {
  const value = Math.abs(amount) % 100;
  const last = value % 10;

  if (value > 10 && value < 20) return 2;
  if (last === 1) return 0;
  if (last >= 2 && last <= 4) return 1;

  return 2;
};

// Название ресурса с числом: "1 руда", "10 руды", "2 золота"
export const resourceAmountLabel = (kind, amount) => {
  const forms = RESOURCE_FORMS[kind];

  return forms ? forms[pluralForm(amount)] : kind;
};

// Пустой запас: по нулю на каждый вид ресурса
export const emptyStock = () =>
  RESOURCE_KINDS.reduce((stock, kind) => ({ ...stock, [kind.id]: 0 }), {});

// Цена вообще есть: пустой cost - объект бесплатный
export const hasCost = (cost) => Boolean(cost) && Object.keys(cost).length > 0;

// Сколько единиц ресурсов стоит цена: сумма по всем видам
export const costTotal = (cost) =>
  Object.entries(cost ?? {}).reduce((sum, [, amount]) => sum + amount, 0);

// Общий пул группы: сумма запаса всех её складов.
// Ресурсы группы не привязаны к конкретному складу при тратах,
// но физически лежат в зданиях: снесли склад - пропал и его запас.
export const groupStockTotals = (buildings, group) => {
  const totals = emptyStock();

  buildings.forEach((building) => {
    if (!building.storage || building.group !== group) return;

    RESOURCE_KINDS.forEach((kind) => {
      totals[kind.id] += building.stock?.[kind.id] ?? 0;
    });
  });

  return totals;
};

// Чего и сколько не хватает для оплаты: пустой объект - ресурсов достаточно
export const missingResources = (stock, cost) =>
  Object.entries(cost ?? {}).reduce((missing, [kind, amount]) => {
    const lack = amount - (stock?.[kind] ?? 0);

    if (lack > 0) missing[kind] = lack;

    return missing;
  }, {});

export const canAfford = (stock, cost) =>
  Object.keys(missingResources(stock, cost)).length === 0;

// Текст цены для кнопок: "10 руды, 2 золота"
export const costLabel = (cost) =>
  Object.entries(cost ?? {})
    .filter(([, amount]) => amount > 0)
    .map(([kind, amount]) => `${amount} ${resourceAmountLabel(kind, amount)}`)
    .join(", ");

// План списания: кто из складов и сколько отдаёт.
// Порядок детерминированный - от ближайшего к месту траты склада,
// при равном расстоянии по id, поэтому ресурсы не "прыгают" между складами.
export const splitPayment = (storages, cost, origin = null) => {
  if (!hasCost(cost) || storages.length === 0) return [];

  const distanceTo = (storage) =>
    origin
      ? Math.hypot(
          storage.position.x - origin.x,
          storage.position.y - origin.y,
        )
      : 0;

  const ordered = [...storages].sort((a, b) => {
    const diff = distanceTo(a) - distanceTo(b);

    if (Math.abs(diff) > 0.0001) return diff;

    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const remaining = { ...cost };
  const payments = [];

  ordered.forEach((storage) => {
    const take = {};
    let taken = 0;

    Object.entries(remaining).forEach(([kind, need]) => {
      if (need <= 0) return;

      const available = storage.stock?.[kind] ?? 0;
      const amount = Math.min(available, need);

      if (amount <= 0) return;

      take[kind] = amount;
      remaining[kind] = need - amount;
      taken += amount;
    });

    if (taken > 0) payments.push({ id: storage.id, take });
  });

  return payments;
};

// Склады группы, из которых можно платить
export const groupStorages = (buildings, group) =>
  buildings.filter((building) => building.storage && building.group === group);

// Сколько единиц ресурсов уже лежит на складе
export const storageUsed = (storage) =>
  RESOURCE_KINDS.reduce(
    (sum, kind) => sum + (storage.stock?.[kind.id] ?? 0),
    0,
  );

// Раскладка ресурсов по складам группы: каждый склад берёт сколько влезает
// (в порядке перечисления видов ресурсов), остаток возвращается.
// Используется для стартовых ресурсов сценария
export const distributeToStorages = (storages, amounts = {}) => {
  const remaining = { ...amounts };

  storages.forEach((storage) => {
    let free = (storage.capacity ?? 0) - storageUsed(storage);

    if (free <= 0) return;

    storage.stock = { ...emptyStock(), ...(storage.stock ?? {}) };

    RESOURCE_KINDS.forEach((kind) => {
      const amount = remaining[kind.id] ?? 0;

      if (amount <= 0 || free <= 0) return;

      const put = Math.min(amount, free);

      storage.stock[kind.id] = (storage.stock[kind.id] ?? 0) + put;
      remaining[kind.id] = amount - put;
      free -= put;
    });
  });

  return remaining;
};

// Хватает ли группе ресурсов на цену
export const canGroupAfford = (buildings, group, cost) =>
  canAfford(groupStockTotals(buildings, group), cost);
