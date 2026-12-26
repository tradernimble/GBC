require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { prisma } = require('./config/prisma');

// Every session token is signed with this. A missing or guessable secret lets
// anyone mint a token for any user, so refuse to start rather than run openly.
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error(
    'FATAL: JWT_SECRET must be set to at least 32 characters.\n' +
    'Generate one with:  node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"'
  );
  process.exit(1);
}

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'degraded', database: 'unreachable' });
  }
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/config', require('./routes/config'));
app.use('/api/dropdowns', require('./routes/dropdowns'));
app.use('/api/lar', require('./routes/lar'));
app.use('/api/amp', require('./routes/amp'));
app.use('/api/res', require('./routes/res'));
app.use('/api/iaf', require('./routes/iaf'));
app.use('/api/lcw', require('./routes/lcw'));
app.use('/api/workflow', require('./routes/workflow'));
app.use('/api/attachments', require('./routes/attachments'));

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

const PORT = process.env.PORT || 4000;
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`LAR API listening on port ${PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}
