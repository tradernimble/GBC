// Create several user accounts at once, all with the same starting password.
//
//   export NEW_USERS_PASSWORD='…'          # the shared password
//   docker compose exec -T -e NEW_USERS_PASSWORD server \
//     node prisma/add-users.js < names.txt
//
// Input (stdin): one person per line, "First Last". Blank lines are ignored.
// Username: first initial + "." + last name, lower case (Afshan Bano → a.bano).
// Role: "Relationship Manager", or set NEW_USERS_ROLE.
// Existing usernames are skipped, so running it twice is harmless.
//
// The names are read from stdin rather than kept in the repository: they are
// a bank's staff, and the repository may be public.

const { PrismaClient } = require('@prisma/client');
const { hashPassword, validatePassword, validateUsername } = require('../src/utils/credentials');

const prisma = new PrismaClient();

const readStdin = () => new Promise((resolve) => {
  let data = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { data += chunk; });
  process.stdin.on('end', () => resolve(data));
});

const letters = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');

async function main() {
  const password = process.env.NEW_USERS_PASSWORD || '';
  const roleName = process.env.NEW_USERS_ROLE || 'Relationship Manager';
  if (!password) throw new Error('Set NEW_USERS_PASSWORD to the shared starting password.');

  const role = await prisma.role.findUnique({ where: { name: roleName } });
  if (!role) throw new Error(`No role called "${roleName}".`);

  const people = (await readStdin())
    .split(/\r?\n/).map((line) => line.trim().split(/\s+/)).filter((parts) => parts[0])
    .map((parts) => ({ firstName: parts[0], lastName: parts.slice(1).join(' ') || parts[0] }));
  if (!people.length) throw new Error('No names on stdin.');

  // One hash for everyone: the password is the same, and bcrypt is slow.
  const passwordHash = await hashPassword(password);
  const created = [];
  const skipped = [];

  for (const p of people) {
    const username = `${letters(p.firstName)[0]}.${letters(p.lastName.split(' ').pop())}`;
    const nameCheck = validateUsername(username);
    if (!nameCheck.valid) { skipped.push(`${p.firstName} ${p.lastName}: ${nameCheck.errors[0]}`); continue; }

    const pwCheck = validatePassword(password, { username, firstName: p.firstName, lastName: p.lastName });
    if (!pwCheck.valid) { skipped.push(`${p.firstName} ${p.lastName}: password ${pwCheck.errors[0]}`); continue; }

    if (await prisma.user.findUnique({ where: { username } })) {
      skipped.push(`${p.firstName} ${p.lastName}: ${username} already exists`);
      continue;
    }
    await prisma.user.create({
      data: { firstName: p.firstName, lastName: p.lastName, username, passwordHash, roleId: role.id },
    });
    created.push(`${username.padEnd(16)} ${p.firstName} ${p.lastName}`);
  }

  console.log(`Created ${created.length} ${roleName} account(s):`);
  created.forEach((line) => console.log(`  ${line}`));
  if (skipped.length) {
    console.log(`Skipped ${skipped.length}:`);
    skipped.forEach((line) => console.log(`  ${line}`));
  }
}

main()
  .catch((err) => { console.error(err.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
