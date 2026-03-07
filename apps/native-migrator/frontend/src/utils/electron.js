/**
 * Electron API detection and initialization
 * 
 * Checks if running in Electron and configures API base URL accordingly
 */

export const isElectron = () => {
  return typeof window !== 'undefined' && window.electronAPI !== undefined;
};

export const getApiUrl = async () => {
  if (isElectron()) {
    // Running in Electron - get backend URL from main process
    const url = await window.electronAPI.getBackendUrl();
    return url;
  }
  
  // Running in browser - use relative paths (proxied by Vite)
  return '';
};

export const getEnvironmentInfo = () => {
  if (isElectron()) {
    return {
      runtime: 'electron',
      platform: window.electronAPI.platform,
      versions: window.electronAPI.versions,
    };
  }
  
  return {
    runtime: 'browser',
    platform: navigator.platform,
    versions: {
      userAgent: navigator.userAgent,
    },
  };
};

export const healthCheck = async () => {
  if (isElectron()) {
    return await window.electronAPI.healthCheck();
  }
  
  // Browser mode - make direct fetch
  try {
    const res = await fetch('/health');
    return await res.json();
  } catch (error) {
    return { status: 'error', message: error.message };
  }
};
