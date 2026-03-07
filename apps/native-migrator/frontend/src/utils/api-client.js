/**
 * API client configuration
 * 
 * Automatically detects environment (Electron vs Browser) and configures base URL
 */

import { isElectron } from './electron';

let apiBaseUrl = '';

export const initializeApiClient = async () => {
  if (isElectron()) {
    apiBaseUrl = await window.electronAPI.getBackendUrl();
  } else {
    // Browser mode - use relative paths
    apiBaseUrl = '';
  }
  return apiBaseUrl;
};

export const getApiBaseUrl = () => apiBaseUrl;

export const apiClient = {
  async get(path) {
    const url = `${apiBaseUrl}${path}`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return response.json();
  },

  async post(path, data) {
    const url = `${apiBaseUrl}${path}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return response.json();
  },

  async put(path, data) {
    const url = `${apiBaseUrl}${path}`;
    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return response.json();
  },

  async delete(path) {
    const url = `${apiBaseUrl}${path}`;
    const response = await fetch(url, {
      method: 'DELETE',
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    return response.json();
  },
};
