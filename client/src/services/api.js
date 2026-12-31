import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('lar_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !window.location.pathname.startsWith('/login')) {
      localStorage.removeItem('lar_token');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export const authApi = {
  login: (username, password) => api.post('/auth/login', { username, password }),
  me: () => api.get('/auth/me'),
  passwordPolicy: () => api.get('/auth/password-policy'),
  changePassword: (currentPassword, newPassword) =>
    api.put('/auth/change-password', { currentPassword, newPassword }),
};

export const configApi = {
  getTenant: () => api.get('/config/tenant'),
  updateTenant: (data) => api.put('/config/tenant', data),
};

export const dropdownApi = {
  getAll: () => api.get('/dropdowns/grouped'),
  // Includes disabled values, so Settings can enable them again.
  getList: (listName) => api.get('/dropdowns', { params: { listName, includeInactive: true } }),
  getListNames: () => api.get('/dropdowns/lists'),
  create: (data) => api.post('/dropdowns', data),
  // { listName, values: [...] } — several values in one go, e.g. pasted from Excel.
  bulkCreate: (data) => api.post('/dropdowns/bulk', data),
  update: (id, data) => api.put(`/dropdowns/${id}`, data),
};

export const userApi = {
  getAll: () => api.get('/users'),
  getRoles: () => api.get('/users/roles'),
  getRelationshipManagers: () => api.get('/users/relationship-managers'),
  create: (data) => api.post('/users', data),
  update: (id, data) => api.put(`/users/${id}`, data),
};

export const larApi = {
  list: (params) => api.get('/lar', { params }),
  get: (id) => api.get(`/lar/${id}`),
  create: (data) => api.post('/lar', data),
  update: (id, data) => api.put(`/lar/${id}`, data),
  remove: (id) => api.delete(`/lar/${id}`),
  saveBorrowers: (id, borrowers) => api.put(`/lar/${id}/borrowers`, { borrowers }),
  saveGuarantors: (id, guarantors) => api.put(`/lar/${id}/guarantors`, { guarantors }),
  saveLoans: (id, loans) => api.put(`/lar/${id}/loans`, { loans }),
  saveSignatures: (id, signatures) => api.put(`/lar/${id}/signatures`, { signatures }),
};

export const ampApi = {
  get: (larId) => api.get(`/amp/${larId}`),
  save: (larId, data) => api.put(`/amp/${larId}`, data),
};

export const resApi = {
  get: (larId) => api.get(`/res/${larId}`),
  populate: (larId) => api.post(`/res/${larId}/populate`),
  importFile: (larId, file) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/res/${larId}/import`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  },
  template: () => api.get('/res/template', { responseType: 'blob' }),
  save: (larId, data) => api.put(`/res/${larId}`, data),
};

export const iafApi = {
  get: (larId) => api.get(`/iaf/${larId}`),
  save: (larId, data) => api.put(`/iaf/${larId}`, data),
};

export const lcwApi = {
  get: (larId) => api.get(`/lcw/${larId}`),
  guidance: (answers) => api.post('/lcw/guidance', answers),
  saveWorksheet: (id, data) => api.put(`/lcw/worksheet/${id}`, data),
};

export const workflowApi = {
  getStages: () => api.get('/workflow/stages'),
  // The approval log is still written for the audit trail but is no longer
  // rendered anywhere. This stays so the trail can be read when it is needed.
  getHistory: (larId) => api.get(`/workflow/${larId}/history`),
  submit: (larId, comments) => api.post(`/workflow/${larId}/submit`, { comments }),
  approve: (larId, comments) => api.post(`/workflow/${larId}/approve`, { comments }),
  returnRequest: (larId, comments, returnToStatus) =>
    api.post(`/workflow/${larId}/return`, { comments, returnToStatus }),
  getNotifications: () => api.get('/workflow/notifications'),
  markRead: (id) => api.put(`/workflow/notifications/${id}/read`),
};

export const attachmentApi = {
  list: (larId) => api.get(`/attachments/${larId}`),
  upload: (larId, file) => {
    const form = new FormData();
    form.append('file', file);
    return api.post(`/attachments/${larId}`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
  remove: (id) => api.delete(`/attachments/${id}`),
  download: (id) => api.get(`/attachments/download/${id}`, { responseType: 'blob' }),
};

export default api;
