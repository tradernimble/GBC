const { prisma } = require('./prisma');

let cache = null;
let cachedAt = 0;
const CACHE_TTL = 60000;

const DEFAULT_CONFIG = {
  app_name: 'Loan Approval Request',
  app_subtitle: 'TCE > $500,000',
  bank_name: 'Bank Name',
  logo_url: '',
  primary_color: '#1565C0',
  secondary_color: '#0D47A1',
  accent_color: '#42A5F5',
  header_bg_color: '#1565C0',
  header_text_color: '#FFFFFF',
  sidebar_bg_color: '#1E3A5F',
  sidebar_text_color: '#FFFFFF',
  sidebar_active_color: '#16A085',
  font_family: 'Inter, Arial, sans-serif',
  currency_symbol: '$',
  currency_code: 'USD',
  tce_threshold: '500000',
  description_text: '',
};

async function getTenantConfig() {
  const now = Date.now();
  if (cache && now - cachedAt < CACHE_TTL) return cache;

  try {
    const rows = await prisma.tenantConfig.findMany();
    const config = { ...DEFAULT_CONFIG };
    for (const row of rows) config[row.key] = row.value;
    cache = config;
    cachedAt = now;
    return config;
  } catch {
    return DEFAULT_CONFIG;
  }
}

function invalidateCache() {
  cache = null;
  cachedAt = 0;
}

module.exports = { getTenantConfig, invalidateCache, DEFAULT_CONFIG };
