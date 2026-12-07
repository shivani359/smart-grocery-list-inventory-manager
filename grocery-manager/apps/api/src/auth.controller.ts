import { BadRequestException, Body, Controller, Get, Post, Req, UnauthorizedException, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { JwtGuard, PrismaService } from './core';

@Controller('auth')
export class AuthController {
  constructor(private prisma: PrismaService, private jwt: JwtService) {}

  @Post('register')
  async register(@Body() d: { email: string; password: string; name?: string }) {
    if (!d.email || !d.password || d.password.length < 6) throw new BadRequestException('Email + password (min 6 chars) required');
    if (await this.prisma.user.findUnique({ where: { email: d.email } })) throw new BadRequestException('Email already used');
    const user = await this.prisma.user.create({ data: { email: d.email, name: d.name, password: await bcrypt.hash(d.password, 10) } });
    const h = await this.prisma.household.create({ data: { name: `${d.name || 'My'} Home`, members: { create: { userId: user.id, role: 'OWNER' } }, lists: { create: {} } } });
    return { token: this.jwt.sign({ sub: user.id }), householdId: h.id };
  }

  @Post('login')
  async login(@Body() d: { email: string; password: string }) {
    const user = await this.prisma.user.findUnique({ where: { email: d.email } });
    if (!user || !(await bcrypt.compare(d.password, user.password))) throw new UnauthorizedException('Wrong email or password');
    return { token: this.jwt.sign({ sub: user.id }) };
  }
}

@Controller('households')
@UseGuards(JwtGuard)
export class HouseholdsController {
  constructor(private prisma: PrismaService) {}

  @Get('me')
  async me(@Req() req) {
    const id = await this.prisma.hh(req.user.sub);
    return this.prisma.household.findUnique({ where: { id }, include: { members: { include: { user: { select: { email: true, name: true } } } } } });
  }

  // Invite = add an existing user (by email) to the shared household
  @Post('invite')
  async invite(@Req() req, @Body() d: { email: string }) {
    const id = await this.prisma.hh(req.user.sub);
    const u = await this.prisma.user.findUnique({ where: { email: d.email } });
    if (!u) throw new BadRequestException('User must register first');
    // move them into this household so lists are shared
    await this.prisma.householdMember.deleteMany({ where: { userId: u.id } });
    return this.prisma.householdMember.create({ data: { userId: u.id, householdId: id } });
  }

  @Get('notifications')
  async notes(@Req() req) {
    const householdId = await this.prisma.hh(req.user.sub);
    return this.prisma.notification.findMany({ where: { householdId }, orderBy: { createdAt: 'desc' }, take: 20 });
  }
}
