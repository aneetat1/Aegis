const MAPS_API_BASE = 'https://maps.googleapis.com/maps/api/js';

declare global {
  interface Window {
    __insideOutMapsPromise?: Promise<typeof google.maps>;
    __insideOutMapsReady?: () => void;
  }
}

export function loadGoogleMaps(apiKey: string): Promise<typeof google.maps> {
  if (!apiKey.trim()) {
    return Promise.reject(new Error('Missing VITE_GOOGLE_MAPS_API_KEY'));
  }

  if (typeof window.google?.maps?.importLibrary === 'function') {
    return Promise.resolve(window.google.maps);
  }

  if (window.__insideOutMapsPromise) {
    return window.__insideOutMapsPromise;
  }

  window.__insideOutMapsPromise = new Promise((resolve, reject) => {
    window.__insideOutMapsReady = () => {
      if (typeof window.google?.maps?.importLibrary !== 'function') {
        reject(new Error('Google Maps JavaScript API loaded without importLibrary.'));
        return;
      }

      resolve(window.google.maps);
    };

    const script = document.createElement('script');
    const params = new URLSearchParams({
      key: apiKey,
      v: 'weekly',
      loading: 'async',
      callback: '__insideOutMapsReady',
    });

    script.src = `${MAPS_API_BASE}?${params.toString()}`;
    script.async = true;
    script.onerror = () => reject(new Error('Failed to load Google Maps JavaScript API.'));
    document.head.appendChild(script);
  });

  return window.__insideOutMapsPromise;
}
