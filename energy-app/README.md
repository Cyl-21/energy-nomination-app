# NomEngine — Energy Demand Nomination Engine
**Location:** Midsayap, North Cotabato, Philippines  
**Weather:** Open-Meteo API (free, no API key required)

## Features
- 7-day rolling electricity demand forecast
- Live weather from Open-Meteo (lat 7.1167, lon 124.8167)
- Holt-Winters / Linear / Naive seasonal models
- CSV upload for historical calibration (format: `datetime,demand_mwh`)
- Hourly imbalance tracker (nominated vs actual)
- CSV export (7-day or single day)

## Quick Start (local)
```bash
npm install
npm start
```

## Deploy to Netlify (free)
1. Push this folder to a GitHub repository
2. Go to https://netlify.com → "Add new site" → "Import from Git"
3. Select your repo — build command `npm run build`, publish dir `build`
4. Click Deploy

## Deploy to Vercel (free)
```bash
npm install -g vercel
vercel
```

## CSV Format
Your historical demand file must have these columns:
```
datetime,demand_mwh
2024-01-01 00:00:00,145.2
2024-01-01 01:00:00,138.7
...
```

## Changing Location
Edit `src/App.jsx` lines 6–7:
```js
const LAT = 7.1167;   // your latitude
const LON = 124.8167; // your longitude
const LOCATION = "Midsayap, North Cotabato";
```
