const prisma = require('./src/prismaClient');

async function check() {
  try {
    const allUsers = await prisma.user.count();
    const tutors = await prisma.user.count({ where: { role: 'Tutor' } });
    const verifiedTutors = await prisma.user.count({ where: { role: 'Tutor', isVerified: true } });

    console.log('--- DB STATUS ---');
    console.log(`Total Users: ${allUsers}`);
    console.log(`Total Tutors: ${tutors}`);
    console.log(`Verified Tutors: ${verifiedTutors}`);
    console.log('-----------------');

    if (verifiedTutors === 0) {
      console.log('Suggestion: You need to log in as Admin and verify a tutor, or update the database directly.');
    }
  } catch (e) {
    console.error(e);
  } finally {
    await prisma.$disconnect();
  }
}

check();
