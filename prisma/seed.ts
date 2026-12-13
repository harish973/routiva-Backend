/* Development seed. Refuses to run in production. Usage: npm run seed */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysFromNow = (n: number) => new Date(Date.now() + n * 86_400_000);

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to seed in production');

  for (const c of [
    { title: '7-day Kickstart', description: 'Complete 7 habits this week', targetCompletions: 7, xpReward: 75, days: 7 },
    { title: '30-day Consistency', description: 'Complete 30 habits this month', targetCompletions: 30, xpReward: 300, days: 30 },
  ]) {
    const exists = await prisma.challenge.findFirst({ where: { title: c.title } });
    if (!exists) {
      await prisma.challenge.create({
        data: {
          title: c.title, description: c.description, targetCompletions: c.targetCompletions, xpReward: c.xpReward,
          startDate: new Date(iso(daysFromNow(0))), endDate: new Date(iso(daysFromNow(c.days))),
        },
      });
    }
  }

  if (process.env.SEED_DEMO !== 'true') return console.log('Challenges seeded. Set SEED_DEMO=true to also create a demo user.');
  const password = process.env.SEED_DEMO_PASSWORD;
  if (!password || password.length < 8) throw new Error('Set SEED_DEMO_PASSWORD (min 8 chars) to create the demo user');

  const user = await prisma.user.upsert({
    where: { email: 'demo@habitflow.dev' },
    update: {},
    create: {
      email: 'demo@habitflow.dev', name: 'Demo User', timezone: 'Asia/Kolkata',
      passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
      settings: { create: {} },
    },
  });
  const health = await prisma.habitCategory.upsert({
    where: { userId_name: { userId: user.id, name: 'Health' } },
    update: {}, create: { userId: user.id, name: 'Health', color: '#10B981' },
  });
  if ((await prisma.habit.count({ where: { userId: user.id } })) === 0) {
    const start = new Date(iso(daysFromNow(-1)));
    await prisma.habit.createMany({
      data: [
        { userId: user.id, categoryId: health.id, title: 'Drink water', frequency: 'DAILY', scheduleDays: [], startDate: start },
        { userId: user.id, categoryId: health.id, title: 'Gym', frequency: 'WEEKLY', scheduleDays: [1, 3, 5], startDate: start },
        { userId: user.id, title: 'Review budget', frequency: 'MONTHLY', scheduleDays: [1], startDate: start },
      ],
    });
  }
  console.log('Demo user ready: demo@habitflow.dev');
}

main().finally(() => prisma.$disconnect());
