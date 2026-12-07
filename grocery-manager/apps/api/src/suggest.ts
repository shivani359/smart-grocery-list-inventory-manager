import { PrismaService } from './core';

export const remaining = (lots: { qty: number; consumedQty: number }[]) =>
  lots.reduce((a, l) => a + (l.qty - l.consumedQty), 0);

// Low stock -> add to list. Expiring in 3 days -> reported (and notified).
export async function suggest(prisma: PrismaService, householdId: string) {
  const items = await prisma.item.findMany({ where: { householdId }, include: { inventory: true } });
  const list = await prisma.mainList(householdId);
  const open = await prisma.groceryEntry.findMany({ where: { listId: list.id, checked: false } });
  const lowstock: any[] = [], expiring: any[] = [];
  for (const it of items) {
    const stock = remaining(it.inventory);
    if (stock < it.minQty && !open.some((e) => e.itemId === it.id)) {
      lowstock.push(await prisma.groceryEntry.create({
        data: { listId: list.id, itemId: it.id, qty: Math.max(1, it.minQty), unit: it.defaultUnit, source: 'lowstock' } }));
    }
    for (const l of it.inventory) {
      if (l.expiryAt && l.qty - l.consumedQty > 0 && l.expiryAt.getTime() - Date.now() < 3 * 86400000)
        expiring.push({ item: it.name, expiryAt: l.expiryAt });
    }
  }
  return { lowstock, expiring };
}

export async function addRecipeToList(prisma: PrismaService, householdId: string, recipeId: string) {
  const r = await prisma.recipe.findFirst({ where: { id: recipeId, householdId }, include: { ingredients: true } });
  if (!r) return { added: 0 };
  const list = await prisma.mainList(householdId);
  let added = 0;
  for (const ing of r.ingredients) {
    const item = await prisma.item.findFirst({ where: { householdId, name: { equals: ing.name, mode: 'insensitive' } }, include: { inventory: true } });
    const have = item ? remaining(item.inventory) : 0;
    const need = ing.qty - have; // only the MISSING amount
    if (need > 0) {
      await prisma.groceryEntry.create({ data: { listId: list.id, itemId: item?.id, customText: ing.name, qty: need, unit: ing.unit, source: 'recipe' } });
      added++;
    }
  }
  return { added };
}
