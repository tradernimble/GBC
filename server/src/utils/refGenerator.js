const { prisma } = require('../config/prisma');

const COUNTER = 'lar_ref';
const PREFIX = process.env.LAR_REF_PREFIX || 'LAR';
const PAD = Number(process.env.LAR_REF_PAD) || 4;

// Reference numbers run LAR0001, LAR0002, … The counter row is incremented
// atomically, so concurrent creates can never collide on a number.
async function generateRefNo(tx = prisma) {
  const counter = await tx.refCounter.upsert({
    where: { name: COUNTER },
    update: { value: { increment: 1 } },
    create: { name: COUNTER, value: 1 },
  });
  return `${PREFIX}${String(counter.value).padStart(PAD, '0')}`;
}

module.exports = { generateRefNo };
