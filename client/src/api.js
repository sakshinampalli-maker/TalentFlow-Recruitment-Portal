const API_BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.errors = data?.errors || {};
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  getHealth: () => request('/health'),
  getWorkflow: () => request('/workflow'),
  getJobs: () => request('/jobs'),
  getCandidates: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== 'All') qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/candidates${suffix}`);
  },
  trackCandidate: (query) =>
    request(`/candidates/track?query=${encodeURIComponent(query)}`),
  getCandidate: (id) => request(`/candidates/${encodeURIComponent(id)}`),
  createCandidate: (payload) =>
    request('/candidates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCandidate: (id, payload) =>
    request(`/candidates/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  transitionCandidate: (id, payload) =>
    request(`/candidates/${encodeURIComponent(id)}/transition`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  scheduleInterview: (id, payload) =>
    request(`/candidates/${encodeURIComponent(id)}/interviews`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveEvaluation: (id, payload) =>
    request(`/candidates/${encodeURIComponent(id)}/evaluation`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  saveOffer: (id, payload) =>
    request(`/candidates/${encodeURIComponent(id)}/offer`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteCandidate: (id) =>
    request(`/candidates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getDatasets: () => request('/datasets'),
  loadMockInput: (index) =>
    request('/datasets/load-mock', {
      method: 'POST',
      body: JSON.stringify(typeof index === 'number' ? { index } : {}),
    }),
  resetPracticeData: () =>
    request('/datasets/reset-practice', {
      method: 'POST',
    }),
};
