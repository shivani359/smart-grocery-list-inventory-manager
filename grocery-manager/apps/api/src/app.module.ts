import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController, HouseholdsController } from './auth.controller';
import { PrismaModule, JwtGuard } from './core';
import { ImportController, InventoryController, ListController, PricesController, RecipesController } from './domain.controller';
import { JobsService } from './jobs';

@Module({
  imports: [PrismaModule, JwtModule.register({ global: true, secret: process.env.JWT_SECRET || 'dev-secret', signOptions: { expiresIn: '7d' } })],
  controllers: [AuthController, HouseholdsController, InventoryController, ListController, RecipesController, PricesController, ImportController],
  providers: [JwtGuard, JobsService],
})
export class AppModule {}
