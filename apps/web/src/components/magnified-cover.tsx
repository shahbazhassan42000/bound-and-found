'use client';

import { type PointerEvent, useRef } from 'react';
import { Cover } from './cover';

/** The view beside the cover is this much bigger than the cover. */
const VIEW = 1.6;
/** Enlarge at least this much, or it is hardly worth it. */
const LEAST_ZOOM = 2;
/** And at most this much, or the pixels begin to show. */
const MOST_ZOOM = 3;
/**
 * A picture saved hardly bigger than it is shown has nothing more to show, so
 * it is not enlarged at all.
 */
const LEAST_DETAIL = 1.25;
/** Between the cover and the view, and between the view and the window's edge. */
const GAP = 24;

const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high);
const px = (value: number) => `${value}px`;

interface Props {
  book: {
    id: number;
    title: string;
    author: string | null;
    coverUrl: string | null;
  };
  /** Give it a width. The height follows. */
  className: string;
}

/**
 * A cover that shows whatever part of it the mouse points at up close, in a
 * larger view beside it, the way shops show their goods. Without room beside
 * it, the cover is enlarged where it is. A touch screen has nothing that
 * points, so it shows the cover as it is.
 */
export function MagnifiedCover({ book, className }: Props) {
  const picture = useRef<HTMLImageElement>(null);
  const lens = useRef<HTMLSpanElement>(null);
  const view = useRef<HTMLSpanElement>(null);
  const enlarged = useRef<HTMLImageElement>(null);
  /** How it is being looked at, while the mouse is over it. */
  const looking = useRef<{ zoom: number; beside: boolean } | null>(null);

  if (!book.coverUrl) return <Cover book={book} className={className} />;

  /*
   * This follows the mouse, so it sets the styles itself rather than render
   * again each time it moves.
   */
  const follow = (event: PointerEvent<HTMLSpanElement>) => {
    const look = looking.current;
    const image = picture.current;
    if (!look) return start(event);
    if (!image || !lens.current || !view.current || !enlarged.current) return;
    const box = image.getBoundingClientRect();
    const { zoom, beside } = look;
    const width = beside ? box.width * VIEW : box.width;
    const height = beside ? box.height * VIEW : box.height;
    // The part of the cover that fills the view.
    const part = { width: width / zoom, height: height / zoom };
    const x = clamp(
      event.clientX - box.left - part.width / 2,
      0,
      box.width - part.width,
    );
    const y = clamp(
      event.clientY - box.top - part.height / 2,
      0,
      box.height - part.height,
    );
    Object.assign(lens.current.style, {
      left: px(x),
      top: px(y),
      width: px(part.width),
      height: px(part.height),
    });
    // Level with the cover, unless that would leave part of it off the screen.
    const edge = GAP / 2;
    const top = beside
      ? clamp(
          box.top,
          edge,
          Math.max(edge, window.innerHeight - height - edge),
        ) - box.top
      : 0;
    Object.assign(view.current.style, {
      left: px(beside ? box.width + GAP : 0),
      top: px(top),
      width: px(width),
      height: px(height),
    });
    Object.assign(enlarged.current.style, {
      width: px(box.width * zoom),
      transform: `translate(${px(-x * zoom)}, ${px(-y * zoom)})`,
    });
  };

  const start = (event: PointerEvent<HTMLSpanElement>) => {
    const image = picture.current;
    if (event.pointerType !== 'mouse' || !lens.current || !view.current) return;
    if (!image?.complete || !image.naturalWidth || !image.clientWidth) return;
    const detail = image.naturalWidth / image.clientWidth;
    if (detail < LEAST_DETAIL) return;
    const box = image.getBoundingClientRect();
    const room = document.documentElement.clientWidth - box.right - 2 * GAP;
    const beside = room >= box.width * VIEW;
    looking.current = {
      zoom: clamp(detail, LEAST_ZOOM, MOST_ZOOM),
      beside,
    };
    follow(event);
    lens.current.hidden = !beside;
    view.current.hidden = false;
    event.currentTarget.style.cursor = 'crosshair';
  };

  const stop = (event: PointerEvent<HTMLSpanElement>) => {
    looking.current = null;
    if (lens.current) lens.current.hidden = true;
    if (view.current) view.current.hidden = true;
    event.currentTarget.style.cursor = '';
  };

  return (
    <span
      className="relative block shrink-0"
      onPointerEnter={start}
      onPointerMove={follow}
      onPointerLeave={stop}
      onPointerCancel={stop}
    >
      <span className={`cover ${className}`}>
        <img
          ref={picture}
          src={book.coverUrl}
          alt=""
          loading="lazy"
          decoding="async"
        />
      </span>
      <span
        ref={lens}
        hidden
        className="pointer-events-none absolute border border-ink/50 bg-paper/30"
      />
      <span
        ref={view}
        hidden
        className="pointer-events-none absolute z-20 overflow-hidden rounded-[4px] bg-paper shadow-[0_14px_36px_rgb(0_0_0/0.22)] ring-1 ring-ink/10"
      >
        <img
          ref={enlarged}
          src={book.coverUrl}
          alt=""
          decoding="async"
          className="absolute top-0 left-0 max-w-none"
        />
      </span>
    </span>
  );
}
