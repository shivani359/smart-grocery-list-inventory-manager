import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Req, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtGuard, PrismaService, toUnit } from './core';
import { addRecipeToList, remaining, suggest } from './suggest';

@Controller('inventory')
@UseGuards(JwtGuard)
export class InventoryController {
  constructor(private prisma: PrismaService) {}

  @Get('overview')
  async overview(@Req() req) {
    const householdId = await this.prisma.hh(req.user.sub);
    const lots = await this.prisma.inventoryLot.findMany({ where: { item: { householdId } }, include: { item: true }, orderBy: { expiryAt: 'asc' } });
    return lots.filter((l) => l.qty - l.consumedQty > 0).map((l) => ({
      lotId: l.id, itemId: l.itemId, itemName: l.item.name, qty: +(l.qty - l.consumedQty).toFixed(2), unit: l.unit, expiryAt: l.expiryAt }));
  }

  // Add stock by item NAME (creates the item if new)
  @Post('lots')
  async addLot(@Req() req, @Body() d: { name: string; qty: number; unit?: string; expiryAt?: string; barcode?: string; category?: string }) {
    if (!d.name || !(d.qty > 0)) throw new BadRequestException('name and qty > 0 required');
    const householdId = await this.prisma.hh(req.user.sub);
    const item = await this.prisma.upsertItem(householdId, d.name, toUnit(d.unit), { barcode: d.barcode, category: d.category });
    return this.prisma.inventoryLot.create({ data: { itemId: item.id, qty: d.qty, unit: toUnit(d.unit), expiryAt: d.expiryAt ? new Date(d.expiryAt) : null } });
  }

  @Post('consume')
  async consume(@Req() req, @Body() d: { lotId: string; qty: number }) {
    const householdId = await this.prisma.hh(req.user.sub);
    const lot = await this.prisma.inventoryLot.findFirst({ where: { id: d.lotId, item: { householdId } } });
    if (!lot) throw new BadRequestException('Lot not found');
    const left = lot.qty - lot.consumedQty;
    return this.prisma.inventoryLot.update({ where: { id: lot.id }, data: { consumedQty: { increment: Math.min(d.qty, left) } } });
  }

  @Patch('items/:id')
  async editItem(@Req() req, @Param('id') id: string, @Body() d: { minQty?: number; preferredAisle?: string }) {
    const householdId = await this.prisma.hh(req.user.sub);
    await this.prisma.item.updateMany({ where: { id, householdId }, data: d });
    return { ok: true };
  }
}

@Controller('list')
@UseGuards(JwtGuard)
export class ListController {
  constructor(private prisma: PrismaService) {}

  @Get('current')
  async current(@Req() req) {
    const householdId = await this.prisma.hh(req.user.sub);
    const l = await this.prisma.mainList(householdId);
    return this.prisma.groceryList.findUnique({ where: { id: l.id }, include: { entries: { include: { item: true }, orderBy: { id: 'asc' } } } });
  }

  @Post('add')
  async add(@Req() req, @Body() d: { customText: string; qty?: number; unit?: string }) {
    const householdId = await this.prisma.hh(req.user.sub);
    const l = await this.prisma.mainList(householdId);
    return this.prisma.groceryEntry.create({ data: { listId: l.id, customText: d.customText, qty: d.qty, unit: d.unit ? toUnit(d.unit) : null, source: 'manual' } });
  }

  @Patch('entry/:id/check')
  async check(@Req() req, @Param('id') id: string, @Body() d: { checked: boolean }) {
    const householdId = await this.prisma.hh(req.user.sub);
    await this.prisma.groceryEntry.updateMany({ where: { id, list: { householdId } }, data: { checked: d.checked } });
    return { ok: true };
  }

  @Post('suggest')
  async sug(@Req() req) { return suggest(this.prisma, await this.prisma.hh(req.user.sub)); }

  @Post('recipe/:id')
  async recipe(@Req() req, @Param('id') id: string) { return addRecipeToList(this.prisma, await this.prisma.hh(req.user.sub), id); }
}

@Controller('recipes')
@UseGuards(JwtGuard)
export class RecipesController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async all(@Req() req) {
    return this.prisma.recipe.findMany({ where: { householdId: await this.prisma.hh(req.user.sub) }, include: { ingredients: true } });
  }

  @Post()
  async create(@Req() req, @Body() d: { title: string; stepsMd?: string; ingredients: { name: string; qty: number; unit?: string }[] }) {
    const householdId = await this.prisma.hh(req.user.sub);
    return this.prisma.recipe.create({ data: { householdId, title: d.title, stepsMd: d.stepsMd || '',
      ingredients: { create: (d.ingredients || []).map((i) => ({ name: i.name, qty: +i.qty, unit: toUnit(i.unit) })) } } });
  }
}

@Controller('prices')
@UseGuards(JwtGuard)
export class PricesController {
  constructor(private prisma: PrismaService) {}

  @Get('item/:itemId/history')
  async history(@Req() req, @Param('itemId') itemId: string) {
    const householdId = await this.prisma.hh(req.user.sub);
    return this.prisma.priceHistory.findMany({ where: { itemId, item: { householdId } }, orderBy: { recordedAt: 'desc' }, take: 5 });
  }
}

@Controller('import')
@UseGuards(JwtGuard)
export class ImportController {
  constructor(private prisma: PrismaService) {}

  @Post('receipt')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async receipt(@Req() req, @UploadedFile() f: Express.Multer.File, @Body() d: { store?: string }) {
    if (!f || !/^image\/(png|jpe?g|webp)$/.test(f.mimetype)) throw new BadRequestException('Upload a png/jpg/webp image');
    const householdId = await this.prisma.hh(req.user.sub);
    const form = new FormData();
    form.append('file', new Blob([f.buffer], { type: f.mimetype }), f.originalname);
    const r = await fetch((process.env.INGEST_URL || 'http://localhost:8000') + '/ocr/receipt', { method: 'POST', body: form });
    const { items } = await r.json();
    for (const it of items) {
      const item = await this.prisma.upsertItem(householdId, it.name, toUnit(it.unit));
      await this.prisma.inventoryLot.create({ data: { itemId: item.id, qty: it.qty, unit: toUnit(it.unit), notes: d.store } });
      await this.prisma.priceHistory.create({ data: { itemId: item.id, store: d.store, price: it.price } });
    }
    return { imported: items.length };
  }

  @Get('barcode/:code')
  async barcode(@Param('code') code: string) {
    const r = await fetch((process.env.INGEST_URL || 'http://localhost:8000') + '/barcode/' + encodeURIComponent(code));
    return r.json();
  }
}
