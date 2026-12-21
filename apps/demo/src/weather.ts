import { createHash } from "node:crypto";

export interface Weather {
  city: string;
  tempC: number;
  condition: "sunny" | "cloudy" | "rain" | "haze" | "windy";
}

const CONDITIONS: Weather["condition"][] = ["sunny", "cloudy", "rain", "haze", "windy"];

/** Fake but stable weather: derived from the city name, no external API or key. */
export function weatherFor(city: string): Weather {
  const h = createHash("sha256").update(city.trim().toLowerCase()).digest();
  return { city, tempC: 5 + (h[0] % 36), condition: CONDITIONS[h[1] % CONDITIONS.length] };
}
