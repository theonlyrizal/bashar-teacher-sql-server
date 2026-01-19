const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  const email = 'admin@example.com'; 
  const user = await prisma.user.findUnique({ where: { email } });
  
  if (!user) {
    console.log('User NOT found:', email);
  } else {
    console.log('User FOUND:', user);
    console.log('Role:', user.role);
    const match = await bcrypt.compare('password', user.passwordHash);
    console.log('Password "password" matches:', match);
  }
}

main()
  .catch(e => console.error(e))
  .finally(async () => await prisma.$disconnect());
