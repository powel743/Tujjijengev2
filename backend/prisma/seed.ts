// prisma/seed.ts
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seeding...');

  // 1. Create a Test Tenant (SACCO)
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'stima-sacco' },
    update: {},
    create: {
      name: 'Stima SACCO Test',
      slug: 'stima-sacco',
      primaryColor: '#1E40AF',
      mpesaPaybill: '174379',
    },
  });
  console.log(`✅ Tenant created: ${tenant.name} (Slug: ${tenant.slug})`);

  // 2. Create a Test Group (Chama)
  const group = await prisma.group.create({
    data: {
      tenantId: tenant.id,
      name: 'Tuesday Tech Fund',
      type: 'MGR',
      contributionAmount: 1000.00,
      cycleDurationDays: 7,
    },
  });
  console.log(`✅ Group created: ${group.name}`);

  // 3. Create a Test User (Admin/Member)
  const passwordHash = await bcrypt.hash('password123', 12);
  const user = await prisma.user.upsert({
    where: {
      tenantId_phone: { tenantId: tenant.id, phone: '254700000000' }
    },
    update: {},
    create: {
      tenantId: tenant.id,
      firstName: 'Test',
      lastName: 'Engineer',
      phone: '254700000000',
      passwordHash,
      role: 'SACCO_ADMIN',
    },
  });
  console.log(`✅ User created: ${user.phone}`);

  // 4. Link User to Group (Create Member with the required memberNumber)
  const member = await prisma.member.create({
    data: {
      groupId: group.id,
      userId: user.id,
      memberNumber: 'ACC-001', // This is what Safaricom will send as BillRefNumber
      walletBalance: 0,
    },
  });
  console.log(`✅ Member created. Account Number for M-Pesa: ${member.memberNumber}`);

  console.log('🌱 Seeding finished successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });