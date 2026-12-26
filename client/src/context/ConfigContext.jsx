import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { configApi } from '../services/api';

const ConfigContext = createContext(null);

const FALLBACK = {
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
  tce_threshold: 500000,
  description_text: '',
};

// Maps tenant config keys onto the CSS custom properties the stylesheet reads.
const CSS_VAR_MAP = {
  primary_color: '--primary',
  secondary_color: '--secondary',
  accent_color: '--accent',
  header_bg_color: '--header-bg',
  header_text_color: '--header-text',
  sidebar_bg_color: '--sidebar-bg',
  sidebar_text_color: '--sidebar-text',
  sidebar_active_color: '--sidebar-active',
  font_family: '--font-family',
};

function applyTheme(config) {
  const root = document.documentElement;
  for (const [key, cssVar] of Object.entries(CSS_VAR_MAP)) {
    if (config[key]) root.style.setProperty(cssVar, config[key]);
  }
  if (config.app_name) document.title = config.app_name;
}

export function ConfigProvider({ children }) {
  const [config, setConfig] = useState(FALLBACK);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const { data } = await configApi.getTenant();
      const merged = { ...FALLBACK, ...data };
      setConfig(merged);
      applyTheme(merged);
    } catch {
      applyTheme(FALLBACK);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const updateConfig = useCallback(async (updates) => {
    const { data } = await configApi.updateTenant(updates);
    const merged = { ...FALLBACK, ...data };
    setConfig(merged);
    applyTheme(merged);
    return merged;
  }, []);

  return (
    <ConfigContext.Provider value={{ config, loading, updateConfig, reload: load }}>
      {children}
    </ConfigContext.Provider>
  );
}

export function useConfig() {
  const ctx = useContext(ConfigContext);
  if (!ctx) throw new Error('useConfig must be used within ConfigProvider');
  return ctx;
}
