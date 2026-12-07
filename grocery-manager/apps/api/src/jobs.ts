import { Injectable, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { PrismaService } from './core';
import { suggest } from './suggest';

// Daily 7am digest per household. Only runs when REDIS_HOST is set.
@Injectable()
export class JobsService implements OnModuleInit {
  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    if (!process.env.REDIS_HOST) return console.log('Jobs disabled (no REDIS_HOST)');
    const connection = { host: process.env.REDIS_HOST, port: 6379 };
    const queue = new Queue('digest', { connection });
    await queue.add('daily-all', {}, { repeat: { pattern: '0 7 * * *' }, jobId: 'daily-all' });
    new Worker('digest', async () => {
      for (const h of await this.prisma.household.findMany()) {
        const { lowstock, expiring } = await suggest(this.prisma, h.id);
        if (lowstock.length || expiring.length)
          await this.prisma.notification.create({ data: { householdId: h.id, kind: 'digest',
            message: `${lowstock.length} low-stock item(s) added to list, ${expiring.length} lot(s) expiring within 3 days.` } });
      }
    }, { connection });
  }
}
