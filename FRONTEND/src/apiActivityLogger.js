import axios from 'axios';

const MAX_FIELDS = 100;
const MAX_DEPTH = 5;
const LOG_ENDPOINT = '/api/client-logs';
const SENSITIVE_FIELD = /password|token|secret|authorization|api[-_]?key/i;

const getEndpoint = (url, baseURL) => {
  try {
    const resolvedUrl = new URL(url, baseURL || window.location.origin);
    return resolvedUrl.pathname;
  } catch {
    return String(url || '').split(/[?#]/, 1)[0];
  }
};

const safeValue = (key, value) => {
  if (SENSITIVE_FIELD.test(key)) return '[REDACTED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return undefined;
};

const collectFieldValues = (value) => {
  if (typeof FormData !== 'undefined' && value instanceof FormData) {
    const fields = {};
    for (const [key, item] of value.entries()) {
      if (Object.keys(fields).length >= MAX_FIELDS) break;
      fields[key] = item instanceof File ? `[File: ${item.name}]` : safeValue(key, item);
    }
    return fields;
  }

  if (typeof URLSearchParams !== 'undefined' && value instanceof URLSearchParams) {
    const fields = {};
    for (const [key, item] of value.entries()) {
      if (Object.keys(fields).length >= MAX_FIELDS) break;
      fields[key] = safeValue(key, item);
    }
    return fields;
  }

  if (typeof value === 'string') {
    try {
      return collectFieldValues(JSON.parse(value));
    } catch {
      return {};
    }
  }

  if (!value || typeof value !== 'object') return {};

  const fields = {};
  const visit = (item, prefix, depth) => {
    if (depth > MAX_DEPTH || Object.keys(fields).length >= MAX_FIELDS) return;
    if (Array.isArray(item)) {
      item.forEach((child, index) => visit(child, `${prefix}[${index}]`, depth + 1));
      return;
    }
    if (!item || typeof item !== 'object') {
      const key = prefix.split(/[.[\]]/).filter(Boolean).pop() || 'value';
      const fieldValue = safeValue(key, item);
      if (prefix && fieldValue !== undefined) fields[prefix] = fieldValue;
      return;
    }

    Object.keys(item).forEach((key) => {
      if (Object.keys(fields).length >= MAX_FIELDS) return;
      const field = prefix ? `${prefix}.${key}` : key;
      if (SENSITIVE_FIELD.test(key)) {
        fields[field] = '[REDACTED]';
      } else {
        visit(item[key], field, depth + 1);
      }
    });
  };

  visit(value, '', 0);
  return fields;
};

const shouldLogEndpoint = (endpoint) =>
  endpoint.includes('/api/') && !endpoint.endsWith(LOG_ENDPOINT);

const logActivity = ({ method, endpoint, status, requestFields, responseFields }) => {
  if (!shouldLogEndpoint(endpoint)) return;

  const message = `[API Activity] ${method.toUpperCase()} ${endpoint}`;
  const details = {
    status,
    requestData: requestFields,
    responseData: responseFields,
  };

  if (typeof status !== 'number' || status >= 400) {
    console.warn(message, details);
  } else {
    console.info(message, details);
  }
};

export const initApiActivityLogging = () => {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, options = {}) => {
    const requestUrl = typeof input === 'string' || input instanceof URL
      ? String(input)
      : input.url;
    const method = options.method || input.method || 'GET';
    const endpoint = getEndpoint(requestUrl);
    const requestFields = collectFieldValues(options.body);

    return originalFetch(input, options).then((response) => {
      if (shouldLogEndpoint(endpoint)) {
        response.clone().json()
          .then((data) => {
            logActivity({
              method,
              endpoint,
              status: response.status,
              requestFields,
              responseFields: collectFieldValues(data),
            });
          })
          .catch(() => {
            logActivity({
              method,
              endpoint,
              status: response.status,
              requestFields,
              responseFields: {},
            });
          });
      }
      return response;
    }, (error) => {
      logActivity({
        method,
        endpoint,
        status: 'NETWORK_ERROR',
        requestFields,
        responseFields: {},
      });
      throw error;
    });
  };

  axios.interceptors.request.use((config) => {
    config.__activityEndpoint = getEndpoint(config.url, config.baseURL);
    config.__activityMethod = config.method || 'get';
    config.__activityRequestFields = collectFieldValues(config.data);
    return config;
  });

  axios.interceptors.response.use((response) => {
    logActivity({
      method: response.config.__activityMethod || response.config.method || 'get',
      endpoint: response.config.__activityEndpoint || getEndpoint(response.config.url, response.config.baseURL),
      status: response.status,
      requestFields: response.config.__activityRequestFields || [],
      responseFields: collectFieldValues(response.data),
    });
    return response;
  }, (error) => {
    const config = error.config || {};
    logActivity({
      method: config.__activityMethod || config.method || 'get',
      endpoint: config.__activityEndpoint || getEndpoint(config.url, config.baseURL),
      status: error.response?.status || 'NETWORK_ERROR',
      requestFields: config.__activityRequestFields || [],
      responseFields: collectFieldValues(error.response?.data),
    });
    return Promise.reject(error);
  });
};
