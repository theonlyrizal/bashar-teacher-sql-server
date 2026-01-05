const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  const email = 'admin@example.com';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (!existing) {
    const hash = await bcrypt.hash('password', 10);
    await prisma.user.create({ data: { email, passwordHash: hash, role: 'Admin', name: 'Admin' } });
    console.log('created admin user: admin@example.com / password');
  } else {
    console.log('admin user exists');
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
