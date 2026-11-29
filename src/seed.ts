import bcrypt from 'bcryptjs';
import { prisma } from './lib/prisma.js';

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

function tomorrowISO(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash('password123', 10);

  const owner = await prisma.user.upsert({
    where: { email: 'owner@demo.dev' },
    update: {},
    create: {
      email: 'owner@demo.dev',
      passwordHash,
      name: 'Studio Owner',
      role: 'CUSTOMER',
    },
  });

  const customer = await prisma.user.upsert({
    where: { email: 'customer@demo.dev' },
    update: {},
    create: {
      email: 'customer@demo.dev',
      passwordHash,
      name: 'Demo Customer',
      role: 'CUSTOMER',
    },
  });

  let business = await prisma.business.findFirst({
    where: { name: 'Rezerv Studio', ownerId: owner.id },
  });
  if (!business) {
    business = await prisma.business.create({
      data: { name: 'Rezerv Studio', ownerId: owner.id },
    });
  }

  const services = [
    { name: 'Haircut', durationMinutes: 30, priceCents: 25000 },
    { name: 'Beard Trim', durationMinutes: 20, priceCents: 15000 },
    { name: 'Coloring', durationMinutes: 60, priceCents: 60000 },
  ];
  for (const svc of services) {
    const existing = await prisma.service.findFirst({
      where: { name: svc.name, businessId: business.id },
    });
    if (!existing) {
      await prisma.service.create({ data: { ...svc, businessId: business.id } });
    }
  }

  // Yarına iki örnek randevu (10:00 Haircut, 14:00 Coloring)
  const tomorrow = tomorrowISO();
  const haircut = await prisma.service.findFirstOrThrow({
    where: { name: 'Haircut', businessId: business.id },
  });
  const coloring = await prisma.service.findFirstOrThrow({
    where: { name: 'Coloring', businessId: business.id },
  });

  const tomorrowAppointments = await prisma.appointment.findMany({
    where: {
      businessId: business.id,
      startsAt: {
        gte: new Date(`${tomorrow}T00:00:00`),
        lt: new Date(new Date(`${tomorrow}T00:00:00`).getTime() + 24 * 60 * 60 * 1000),
      },
    },
  });
  if (tomorrowAppointments.length === 0) {
    await prisma.appointment.create({
      data: {
        businessId: business.id,
        serviceId: haircut.id,
        customerId: customer.id,
        startsAt: new Date(`${tomorrow}T10:00:00`),
        endsAt: new Date(`${tomorrow}T10:30:00`),
      },
    });
    await prisma.appointment.create({
      data: {
        businessId: business.id,
        serviceId: coloring.id,
        customerId: customer.id,
        startsAt: new Date(`${tomorrow}T14:00:00`),
        endsAt: new Date(`${tomorrow}T15:00:00`),
      },
    });
  }

  console.log('Seed complete!');
  console.log('  Owner login:    owner@demo.dev / password123');
  console.log('  Customer login: customer@demo.dev / password123');
  console.log(`  Business id: ${business.id} (open 09:00-17:00)`);
  console.log(`  Demo appointments tomorrow (${tomorrow}): 10:00 Haircut, 14:00 Coloring`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
