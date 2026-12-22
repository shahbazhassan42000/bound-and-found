import { Injectable, Logger } from '@nestjs/common';
import { env } from '../config/env.js';
import type { CoverSuggestion } from '../contract.js';
import { LOOKUP_HEADERS } from '../pictures/remote-picture.js';

const TIMEOUT_MS = 7_000;
const SHOWN = 12;

interface OpenLibraryResult {
  docs?: { title: string; author_name?: string[]; cover_i?: number }[];
}
interface AppleBooksResult {
  results?: {
    trackId: number;
    trackName: string;
    artistName?: string;
    artworkUrl100?: string;
  }[];
}
interface GoogleBooksResult {
  items?: {
    id: string;
    volumeInfo: {
      title: string;
      authors?: string[];
      imageLinks?: { thumbnail?: string };
    };
  }[];
}

const words = (value: string) =>
  value.toLocaleLowerCase('en').match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Google Books lists a thumbnail 128 pixels wide, some with a page curl drawn
 * on a corner. Without the curl, and asking for a width, Google sends the
 * largest picture it has up to that width. (Its zoom levels are no good for
 * this: past 1, some books get an "image not available" picture instead.)
 */
export function googleCover(thumbnail: string, width: number): string {
  const url = new URL(thumbnail.replace(/^http:/, 'https:'));
  url.searchParams.delete('edge');
  url.searchParams.set('fife', `w${width}`);
  return url.href;
}

/** 1 when the titles use the same words, falling as they drift apart. */
export function titleMatch(wanted: string, found: string): number {
  const a = new Set(words(wanted));
  const b = new Set(words(found));
  if (a.size === 0 || b.size === 0) return 0;
  const shared = [...a].filter((word) => b.has(word)).length;
  return (2 * shared) / (a.size + b.size);
}

/*
 * Goodreads closed its public API in 2020. Open Library and Apple Books both
 * answer without a key. Google Books needs one, so it only joins in when
 * GOOGLE_BOOKS_API_KEY is set.
 */
@Injectable()
export class CoverSearch {
  private readonly logger = new Logger('CoverSearch');

  async find(title: string, author?: string): Promise<CoverSuggestion[]> {
    const sources = [
      this.openLibrary(title, author),
      this.appleBooks(title, author),
      ...(env.GOOGLE_BOOKS_API_KEY ? [this.googleBooks(title, author)] : []),
    ];

    const found: CoverSuggestion[] = [];
    for (const outcome of await Promise.allSettled(sources)) {
      if (outcome.status === 'fulfilled') found.push(...outcome.value);
      // One source being down still leaves the others.
      else this.logger.warn(`A cover source failed: ${String(outcome.reason)}`);
    }

    const score = (suggestion: CoverSuggestion) =>
      titleMatch(title, suggestion.title) +
      (author && suggestion.author
        ? titleMatch(author, suggestion.author) / 2
        : 0);
    return found
      .map((suggestion) => ({ suggestion, score: score(suggestion) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, SHOWN)
      .map(({ suggestion }) => suggestion);
  }

  private async openLibrary(
    title: string,
    author?: string,
  ): Promise<CoverSuggestion[]> {
    const query = new URLSearchParams({
      title,
      limit: '12',
      fields: 'title,author_name,cover_i',
    });
    if (author) query.set('author', author);
    const { docs = [] } = await getJson<OpenLibraryResult>(
      `https://openlibrary.org/search.json?${query}`,
    );
    return docs.flatMap(({ title: name, author_name, cover_i }) =>
      cover_i && cover_i > 0
        ? {
            id: `ol-${cover_i}`,
            source: 'Open Library' as const,
            title: name,
            author: author_name?.[0] ?? null,
            thumbnailUrl: `https://covers.openlibrary.org/b/id/${cover_i}-M.jpg`,
            imageUrl: `https://covers.openlibrary.org/b/id/${cover_i}-L.jpg`,
          }
        : [],
    );
  }

  private async appleBooks(
    title: string,
    author?: string,
  ): Promise<CoverSuggestion[]> {
    const query = new URLSearchParams({
      term: author ? `${title} ${author}` : title,
      media: 'ebook',
      limit: '8',
    });
    const { results = [] } = await getJson<AppleBooksResult>(
      `https://itunes.apple.com/search?${query}`,
    );
    return results.flatMap((result) =>
      result.artworkUrl100
        ? {
            id: `apple-${result.trackId}`,
            source: 'Apple Books' as const,
            title: result.trackName,
            author: result.artistName ?? null,
            thumbnailUrl: result.artworkUrl100.replace('100x100', '300x300'),
            imageUrl: result.artworkUrl100.replace('100x100', '900x900'),
          }
        : [],
    );
  }

  private async googleBooks(
    title: string,
    author?: string,
  ): Promise<CoverSuggestion[]> {
    const query = new URLSearchParams({
      q: `intitle:${title}${author ? ` inauthor:${author}` : ''}`,
      maxResults: '8',
      key: env.GOOGLE_BOOKS_API_KEY ?? '',
    });
    const { items = [] } = await getJson<GoogleBooksResult>(
      `https://www.googleapis.com/books/v1/volumes?${query}`,
    );
    return items.flatMap(({ id, volumeInfo }) => {
      const image = volumeInfo.imageLinks?.thumbnail;
      return image
        ? {
            id: `google-${id}`,
            source: 'Google Books' as const,
            title: volumeInfo.title,
            author: volumeInfo.authors?.[0] ?? null,
            thumbnailUrl: googleCover(image, 300),
            // Covers are kept at up to 640 pixels wide. See PictureStorage.
            imageUrl: googleCover(image, 800),
          }
        : [];
    });
  }
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, {
    headers: LOOKUP_HEADERS,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`${new URL(url).hostname} answered ${response.status}`);
  }
  return (await response.json()) as T;
}
