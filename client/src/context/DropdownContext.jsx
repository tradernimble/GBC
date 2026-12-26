import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { dropdownApi } from '../services/api';
import { useAuth } from './AuthContext';

const DropdownContext = createContext(null);

export function DropdownProvider({ children }) {
  const { user } = useAuth();
  const [lists, setLists] = useState({});
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data } = await dropdownApi.getAll();
      setLists(data);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  // Returns plain string options for a named list; unknown lists yield [].
  const options = useCallback(
    (listName) => (lists[listName] || []).map(o => o.value),
    [lists]
  );

  return (
    <DropdownContext.Provider value={{ lists, options, loading, reload: load }}>
      {children}
    </DropdownContext.Provider>
  );
}

export function useDropdowns() {
  const ctx = useContext(DropdownContext);
  if (!ctx) throw new Error('useDropdowns must be used within DropdownProvider');
  return ctx;
}
