// Captures uncaught client-side errors and unhandled promise rejections and
// ships them to the backend (security_audit_log, event_type CLIENT_ERROR) so
// they don't just vanish into the browser console.
const BASE = process.env.REACT_APP_API_BASE_URL;
const MAX_STACK_LENGTH = 2000;

const getStoredUser = () => {
  try {
    const saved = localStorage.getItem('userData');
    return saved ? JSON.parse(saved) : null;
  } catch {
    return null;
  }
};

const send = (payload) => {
  if (!BASE) return;
  const user = getStoredUser();
  const token = localStorage.getItem('token');
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (user?.client_id || user?.id) headers['x-client-id'] = String(user.client_id || user.id);
  if (user?.role) headers['x-role'] = String(user.role).toLowerCase();

  fetch(`${BASE}/api/client-logs`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {
    // Logging must never itself throw or surface an error to the user.
  });
};

export const initClientLogging = () => {
  window.addEventListener('error', (event) => {
    send({
      message: event.message,
      stack: event.error?.stack?.slice(0, MAX_STACK_LENGTH),
      url: window.location.href,
      userAgent: navigator.userAgent,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    send({
      message: reason?.message || String(reason),
      stack: reason?.stack?.slice(0, MAX_STACK_LENGTH),
      url: window.location.href,
      userAgent: navigator.userAgent,
    });
  });
};
