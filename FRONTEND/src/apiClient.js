const BASE_URL = process.env.REACT_APP_API_BASE_URL || '';

/**
 * Returns standard request headers with Authorization Bearer token
 * and fallback context headers.
 */
export const getAuthHeaders = (extraHeaders = {}) => {
  const token = localStorage.getItem('token');
  const headers = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const userDataStr = localStorage.getItem('userData');
    if (userDataStr) {
      const userData = JSON.parse(userDataStr);
      if (userData.client_id || userData.id) {
        headers['x-client-id'] = String(userData.client_id || userData.id);
      }
      if (userData.role) {
        headers['x-role'] = String(userData.role).toLowerCase();
      }
    }
  } catch (err) {
    // Ignore JSON parsing errors
  }

  return headers;
};

/**
 * Wrapper around standard fetch that automatically attaches JWT headers
 * and redirects on 401 unauthorized responses.
 */
export const authFetch = async (url, options = {}) => {
  const fullUrl = url.startsWith('http') ? url : `${BASE_URL}${url}`;
  const isFormData = options.body instanceof FormData;
  const customHeaders = options.headers || {};

  const headers = getAuthHeaders(customHeaders);
  if (isFormData) {
    delete headers['Content-Type']; // Let browser set boundary
  }

  try {
    const response = await fetch(fullUrl, {
      ...options,
      headers,
    });

    if (response.status === 401 && !url.includes('/api/auth/login')) {
      console.warn('Session expired or unauthorized (401). Clearing storage.');
      localStorage.removeItem('token');
      localStorage.removeItem('isLoggedIn');
      localStorage.removeItem('userData');
      localStorage.removeItem('userRole');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }

    return response;
  } catch (error) {
    throw error;
  }
};
