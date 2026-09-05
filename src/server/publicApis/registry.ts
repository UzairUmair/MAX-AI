import type { PublicApiAdapter, PublicApiDefinition } from "./types";
import { airQualityAdapter } from "./adapters/airQuality";
import { booksAdapter } from "./adapters/books";
import { catAdapter } from "./adapters/cat";
import { countryAdapter } from "./adapters/country";
import { cryptoAdapter } from "./adapters/crypto";
import { currencyAdapter } from "./adapters/currency";
import { dictionaryAdapter } from "./adapters/dictionary";
import { dogAdapter } from "./adapters/dog";
import { githubStatusAdapter } from "./adapters/githubStatus";
import { holidaysAdapter } from "./adapters/holidays";
import { issAdapter } from "./adapters/iss";
import { jokeAdapter } from "./adapters/joke";
import { weatherAdapter } from "./adapters/weather";

export const publicApiAdapters: PublicApiAdapter[] = [
  weatherAdapter,
  airQualityAdapter,
  currencyAdapter,
  cryptoAdapter,
  countryAdapter,
  dictionaryAdapter,
  dogAdapter,
  catAdapter,
  issAdapter,
  githubStatusAdapter,
  booksAdapter,
  holidaysAdapter,
  jokeAdapter,
];

export const publicApiRegistry: PublicApiDefinition[] = publicApiAdapters.map((adapter) => adapter.definition);

export function getPublicApiAdapter(id: string): PublicApiAdapter | undefined {
  return publicApiAdapters.find((adapter) => adapter.definition.id === id);
}

export function publicApiProviderEnabled(id: string, configured?: Record<string, boolean>): boolean {
  if (configured && Object.prototype.hasOwnProperty.call(configured, id)) return configured[id] !== false;
  return getPublicApiAdapter(id)?.definition.enabledByDefault === true;
}
