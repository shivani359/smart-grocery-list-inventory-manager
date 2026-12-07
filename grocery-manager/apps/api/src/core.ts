import { CanActivate, ExecutionContext, ForbiddenException, Global, Injectable, Module, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient, Unit } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  async onModuleInit() { await this.$connect(); }
  // multi-tenant check: every request works inside the caller's household
  async hh(userId: string) {
    const m = await this.householdMember.findFirst({ where: { userId } });
    if (!m) throw new ForbiddenException('No household');
    return m.householdId;
  }
  async mainList(householdId: string) {
    return (await this.groceryList.findFirst({ where: { householdId } })) ||
      this.groceryList.create({ data: { householdId } });
  }
  async upsertItem(householdId: string, name: string, unit: Unit = 'PIECE', extra: any = {}) {
    const found = await this.item.findFirst({ where: { householdId, name: { equals: name, mode: 'insensitive' } } });
    return found || this.item.create({ data: { householdId, name, defaultUnit: unit, ...extra } });
  }
}

@Injectable()
export class JwtGuard implements CanActivate {
  constructor(private jwt: JwtService) {}
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    try { req.user = this.jwt.verify(token); return true; }
    catch { throw new UnauthorizedException(); }
  }
}

@Global()
@Module({ providers: [PrismaService], exports: [PrismaService] })
export class PrismaModule {}

export const toUnit = (u?: string): Unit => {
  const v = (u || 'PIECE').toUpperCase();
  return (['PIECE', 'G', 'KG', 'ML', 'L', 'TBSP', 'TSP', 'PACK'].includes(v) ? v : 'PIECE') as Unit;
};
