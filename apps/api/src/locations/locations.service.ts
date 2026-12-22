import { Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { City, CityWithBooks } from '../contract.js';
import type { Database, Transaction } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { book, location } from '../database/schema.js';
import { citySlug, tidyCityName } from './city-name.js';

export const cityName = z
  .string('Choose a city')
  .trim()
  .max(60, 'That city name is too long')
  .refine((value) => citySlug(value).length >= 2, 'Enter the name of a city')
  .transform(tidyCityName);

@Injectable()
export class LocationsService {
  constructor(@InjectDatabase() private readonly db: Database) {}

  /** Cities that have books on the shelf, fullest first. */
  async withBooks(): Promise<CityWithBooks[]> {
    return this.db
      .select({
        id: location.id,
        name: location.name,
        bookCount: count(book.id),
      })
      .from(location)
      .innerJoin(
        book,
        and(
          eq(book.locationId, location.id),
          isNull(book.removedAt),
          isNull(book.hiddenAt),
        ),
      )
      .groupBy(location.id)
      .orderBy(desc(count(book.id)), asc(location.name));
  }

  /** Reuses a city however it was spelled, and adds it when it is new. */
  async findOrCreate(
    name: string,
    db: Database | Transaction = this.db,
  ): Promise<City> {
    const slug = citySlug(name);
    const columns = { id: location.id, name: location.name };
    const existing = () =>
      db.select(columns).from(location).where(eq(location.slug, slug));

    const [known] = await existing();
    if (known) return known;

    const [added] = await db
      .insert(location)
      .values({ name: tidyCityName(name), slug })
      .onConflictDoNothing({ target: location.slug })
      .returning(columns);
    if (added) return added;

    // Someone else added it between the two queries.
    const [raced] = await existing();
    if (!raced) throw new Error(`Could not save the city "${name}"`);
    return raced;
  }
}
