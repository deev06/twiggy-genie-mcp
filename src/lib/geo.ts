/** Centre of each city's restaurants in the dataset; the default delivery point. */
export const CITIES = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
} as const;
export type City = keyof typeof CITIES;
export const CITY_NAMES = Object.keys(CITIES) as City[];

const ALIASES: Record<string, City> = {
  bangalore: "Bengaluru", blr: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai", poona: "Pune",
};

export function parseCity(raw: string): City | undefined {
  const key = raw.trim().toLowerCase();
  return CITY_NAMES.find((c) => c.toLowerCase() === key) ?? ALIASES[key];
}

type Point = { lat: number; lng: number };

export function distanceKm(a: Point, b: Point) {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const ROAD_FACTOR = 1.3; // roads are longer than a straight line
const RIDER_KMH = 25;

export function travelMinutes(a: Point, b: Point) {
  return Math.ceil((distanceKm(a, b) * ROAD_FACTOR * 60) / RIDER_KMH);
}
