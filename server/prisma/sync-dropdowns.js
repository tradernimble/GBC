// Bring the dropdown lists of an existing install in line with
// data/dropdowns.json:
//
//   docker compose exec server node prisma/sync-dropdowns.js
//
// For every list in the file, each value is added if missing, re-enabled if it
// was disabled, and put in the file's order. Values in that list that the file
// does not contain are disabled, not deleted: requests already saved with them
// keep showing them, the same as disabling a value in Settings.
// Lists the file does not mention are left alone.

const { PrismaClient } = require('@prisma/client');
const DROPDOWNS = require('./data/dropdowns.json');

const prisma = new PrismaClient();

async function main() {
  let added = 0;
  let disabled = 0;

  for (const [listName, values] of Object.entries(DROPDOWNS)) {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.dropdownList.findMany({ where: { listName } });
      const known = new Set(existing.map((row) => row.value));

      for (let i = 0; i < values.length; i++) {
        if (!known.has(values[i])) added++;
        await tx.dropdownList.upsert({
          where: { listName_value: { listName, value: values[i] } },
          update: { displayOrder: i, isActive: true },
          create: { listName, value: values[i], displayOrder: i },
        });
      }

      const keep = new Set(values);
      const stale = existing.filter((row) => row.isActive && !keep.has(row.value));
      if (stale.length) {
        await tx.dropdownList.updateMany({
          where: { id: { in: stale.map((row) => row.id) } },
          data: { isActive: false },
        });
        disabled += stale.length;
      }
    }, { timeout: 60000 });
  }

  const lists = Object.keys(DROPDOWNS).length;
  const total = Object.values(DROPDOWNS).reduce((sum, v) => sum + v.length, 0);
  console.log(`Dropdowns synced: ${lists} lists, ${total} active values (${added} added, ${disabled} disabled).`);
}

main()
  .catch((err) => {
    console.error('Dropdown sync failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
