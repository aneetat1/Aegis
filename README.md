# Aegis

Autonomous Emergency Ground Intelligence System. This repo currently contains a React/Vite Indoor GPS prototype for:

- full-screen Google Maps-style building search
- browser-location-centered outdoor map
- building selection and confirmation
- managed-agent progress timeline after confirmation
- draft indoor route output when the simulated agents finish

## Getting Started

```bash
npm install
cp .env.example .env
npm run dev
```

Set your browser Maps key in `.env`:

```bash
VITE_GOOGLE_MAPS_API_KEY=your_google_maps_browser_key_here
```

Open the local URL Vite prints. Without a key, the app falls back to demo mode.

## Google Maps API

Enable these APIs in the same Google Cloud project:

- Maps JavaScript API
- Places API
- Places API (New)

## Checks

Run the build and test suite:

```bash
npm run check
```
