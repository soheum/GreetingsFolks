"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { useSearchParams } from "next/navigation";
import { ENVELOPES, type Envelope } from "@/data/envelopes";
import { getViewDetailsCopy } from "@/data/view-details";
import { useLocale } from "@/lib/locale";
import { preventArtworkContextMenu } from "@/lib/artwork-protection";
import { Footer } from "./Footer";
import { EnvelopeVisual, PostcardStack } from "./PostcardStack";
import { ViewDetailsModal } from "./ViewDetailsModal";

const CATEGORIES = [
  { id: "celebrations", flats: [2, 8, 7, 10] },
  { id: "get-well", flats: [4] },
  { id: "thinking-of-you", flats: [6, 5, 1] },
  { id: "congratulations", flats: [8, 10] },
  { id: "good-luck", flats: [1, 9, 10] },
] as const;

/** 모두보기 grid order (flat numbers). */
const ALL_GRID_ORDER = [1, 7, 8, 5, 4, 6, 3, 9, 2, 10] as const;

type CategoryId = (typeof CATEGORIES)[number]["id"];

const STEPS = CATEGORIES.flatMap((category) =>
  category.flats.map((_, index) => ({
    categoryId: category.id,
    index,
  })),
);

/** Every category's letters, in category order, so the row continues across categories. */
const CAROUSEL = STEPS.flatMap((step) => {
  const owner = CATEGORIES.find((item) => item.id === step.categoryId);
  const flat = owner?.flats[step.index];
  if (flat == null) {
    return [];
  }
  const envelope = ENVELOPES.find((item) => flatNumber(item) === flat);
  if (!envelope) {
    return [];
  }
  return [{ categoryId: step.categoryId, envelope }];
});

const OPEN_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const ROW_GAP = "1.5rem";
/** One of the three columns, matching the gap on either side of the row. */
const SLOT = "((100cqi - 6rem) / 3)";

function flatNumber(envelope: Envelope) {
  const src =
    envelope.layers?.find((layer) => layer.anchor === "fill")?.src ??
    envelope.src ??
    "";
  return Number(src.match(/flat_(\d+)/)?.[1] ?? 0);
}

function envelopesFor(flats: readonly number[]) {
  return flats.flatMap((flat) => {
    const envelope = ENVELOPES.find((item) => flatNumber(item) === flat);
    return envelope ? [envelope] : [];
  });
}

function firstStepOf(categoryId: CategoryId) {
  return CAROUSEL.findIndex((item) => item.categoryId === categoryId);
}

function categoryLabel(id: CategoryId, t: ReturnType<typeof useLocale>["t"]) {
  switch (id) {
    case "celebrations":
      return t.categoryCelebrations;
    case "get-well":
      return t.categoryGetWell;
    case "thinking-of-you":
      return t.categoryThinkingOfYou;
    case "congratulations":
      return t.categoryCongratulations;
    case "good-luck":
      return t.categoryGoodLuck;
  }
}

/** Shift the row so the active slot's center sits on the page center. */
function rowShift(activeIndex: number) {
  return `translateX(calc(-1 * (${activeIndex} * (${SLOT} + ${ROW_GAP}) + ${SLOT} / 2)))`;
}

function isSmallScreen() {
  return window.matchMedia("(max-width: 767px)").matches;
}

/** Keep the arched 상징 line short enough to sit above the title. */
function arcMeanings(meanings: string) {
  const parts = meanings
    .split(/\s*[·,]\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const join = (items: string[]) => items.join(" · ");
  let chosen = parts;

  while (chosen.length > 1 && join(chosen).length > 16) {
    let longest = 0;
    chosen.forEach((part, index) => {
      if (part.length > chosen[longest].length) {
        longest = index;
      }
    });
    chosen = chosen.filter((_, index) => index !== longest);
  }

  return join(chosen);
}

function arcCharWeight(char: string) {
  if (char === " ") {
    return 0.28;
  }
  if (char === "·" || char === "." || char === ",") {
    return 0.4;
  }
  return 1;
}

/** Screen size of the arched 상징 line. Kept fixed so every envelope matches. */
const ARC_FONT_PX = 9.5;

function MeaningArc({ text }: { text: string }) {
  const chars = Array.from(text);
  if (chars.length === 0) {
    return null;
  }

  const fontSize = 13;
  const weights = chars.map(arcCharWeight);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const spread = Math.min(1.25, Math.max(0.65, total * 0.11));
  const radius = (total * fontSize * 0.95) / spread;
  const topPad = fontSize;
  const cy = radius + topPad;
  const width = 2 * (radius * Math.sin(spread / 2) + fontSize);
  const height = topPad + radius * (1 - Math.cos(spread / 2)) + fontSize * 0.35;
  const cx = width / 2;
  let cursor = 0;
  const centers = weights.map((weight) => {
    const center = (cursor + weight / 2) / total;
    cursor += weight;
    return center;
  });

  const scale = ARC_FONT_PX / fontSize;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width * scale}
      height={height * scale}
      className="max-w-full"
      role="img"
      aria-label={text}
    >
      {chars.map((char, index) => {
        const angle = -spread / 2 + centers[index] * spread;
        const theta = -Math.PI / 2 + angle;
        const x = cx + radius * Math.cos(theta);
        const y = cy + radius * Math.sin(theta);
        const rotate = (angle * 180) / Math.PI;

        return (
          <text
            key={`${char}-${index}`}
            x={x}
            y={y}
            textAnchor="middle"
            fill="#ec0000"
            fontSize={fontSize}
            transform={`rotate(${rotate} ${x} ${y})`}
            style={{ fontFamily: "inherit" }}
          >
            {char}
          </text>
        );
      })}
    </svg>
  );
}

/** Pixel sizes of `flat_N_closed.webp` and `flat_N_letter.webp`. */
const GRID_ART: Record<number, { envelope: [number, number]; letter: [number, number] }> = {
  1: { envelope: [821, 559], letter: [1702, 1138] },
  2: { envelope: [1845, 1302], letter: [1245, 1779] },
  3: { envelope: [1922, 1316], letter: [1292, 1807] },
  4: { envelope: [1533, 1151], letter: [1433, 1020] },
  5: { envelope: [1512, 1131], letter: [1442, 1043] },
  6: { envelope: [1375, 1177], letter: [1316, 1127] },
  7: { envelope: [1902, 1298], letter: [1795, 1203] },
  8: { envelope: [1892, 1311], letter: [1795, 1202] },
  9: { envelope: [1133, 1802], letter: [1067, 1776] },
  10: { envelope: [1465, 2053], letter: [1165, 1721] },
};

const GRID_CELL_ASPECT = 4 / 3;
/** Width only. Envelope height follows each image's own proportions. */
const FLAT9_WIDTH_OF_FLAT1_HEIGHT = 0.9;

type ArtGeometry = {
  envelopeWidth: number;
  letterWidth: number;
  letterHeight: number;
  letterLeft: number;
  boxWidth: number;
  boxHeight: number;
};

/**
 * Lays the letter over the envelope's top-right corner. Envelope and letter
 * share a bottom edge so letters line up across a grid row. Sizes are in
 * envelope heights. Flat 6's letter sits a little to the right on the envelope;
 * the pair is still centered under the title.
 */
function artGeometry(flat: number): ArtGeometry {
  const art = GRID_ART[flat] ?? GRID_ART[7];
  const [ew, eh] = art.envelope;
  const [lw, lh] = art.letter;
  const tallLetter = lh > lw;
  const tallEnvelope = eh > ew;

  const envelopeWidth = ew / eh;
  const letterHeight = tallLetter && !tallEnvelope ? 1.0 : tallEnvelope ? 0.92 : 0.88;
  const letterWidth = (letterHeight * lw) / lh;
  /** Share of the letter's width that sits over the envelope. */
  const overlap = tallEnvelope ? 0.98 : tallLetter ? 0.9 : flat === 6 ? 0.9 : 0.68;
  const letterLeft = envelopeWidth - letterWidth * overlap;
  const boxWidth = Math.max(envelopeWidth, letterLeft + letterWidth);
  const boxHeight = Math.max(1, letterHeight);

  return { envelopeWidth, letterWidth, letterHeight, letterLeft, boxWidth, boxHeight };
}

/** Envelope size as a fraction of the grid cell, before the final scale. */
function envelopeCellFractions(flat: number) {
  const geom = artGeometry(flat);
  const boxAspect = geom.boxWidth / geom.boxHeight;
  const wide = boxAspect > GRID_CELL_ASPECT;
  const boxWidthFrac = wide ? 1 : boxAspect / GRID_CELL_ASPECT;
  const boxHeightFrac = wide ? GRID_CELL_ASPECT / boxAspect : 1;
  return {
    width: boxWidthFrac * (geom.envelopeWidth / geom.boxWidth),
    height: boxHeightFrac * (1 / geom.boxHeight),
  };
}

/** Envelope width as a fraction of the cell, when this flat has a custom width. */
function envelopeTargetWidth(flat: number) {
  const flat1 = envelopeCellFractions(1);

  if (flat === 2 || flat === 4 || flat === 5 || flat === 6) {
    return flat1.width;
  }
  if (flat === 9) {
    return (FLAT9_WIDTH_OF_FLAT1_HEIGHT * flat1.height) / GRID_CELL_ASPECT;
  }
  return null;
}

/**
 * Places a resized envelope at the target width, keeping the envelope's own
 * proportions. The letter keeps its aspect ratio and its height next to the envelope.
 */
function sizedEnvelopeLayout(flat: number, envW: number, geom: ArtGeometry) {
  const [lw, lh] = (GRID_ART[flat] ?? GRID_ART[7]).letter;
  const letterAspect = lw / lh;
  const envH = (envW * GRID_CELL_ASPECT) / geom.envelopeWidth;
  const letH = geom.letterHeight * envH;
  const letW = (letH * letterAspect) / GRID_CELL_ASPECT;
  const overlap = (geom.envelopeWidth - geom.letterLeft) / geom.letterWidth;
  const letLeft = envW - overlap * letW;
  const setLeft = Math.min(0, letLeft);
  const setWidth = Math.max(envW, letLeft + letW) - setLeft;
  const setHeight = Math.max(envH, letH);
  const pct = (value: number) => `${(value * 100).toFixed(4)}%`;

  return {
    box: { width: pct(setWidth), height: pct(setHeight) },
    envelope: {
      left: pct((0 - setLeft) / setWidth),
      top: pct((setHeight - envH) / setHeight),
      width: pct(envW / setWidth),
      height: pct(envH / setHeight),
    },
    letter: {
      left: pct((letLeft - setLeft) / setWidth),
      top: pct((setHeight - letH) / setHeight),
      width: pct(letW / setWidth),
      height: pct(letH / setHeight),
    },
  };
}

function letterWithEnvelopeLayout(flat: number) {
  const geom = artGeometry(flat);
  const targetWidth = envelopeTargetWidth(flat);
  if (targetWidth != null) {
    return sizedEnvelopeLayout(flat, targetWidth, geom);
  }

  const { envelopeWidth, letterWidth, letterHeight, letterLeft, boxWidth, boxHeight } = geom;
  const pct = (value: number, total: number) => `${(value / total) * 100}%`;
  const boxAspect = boxWidth / boxHeight;

  return {
    box:
      boxAspect > GRID_CELL_ASPECT
        ? { width: "100%", height: pct(GRID_CELL_ASPECT, boxAspect) }
        : { width: pct(boxAspect, GRID_CELL_ASPECT), height: "100%" },
    envelope: {
      left: "0%",
      top: pct(boxHeight - 1, boxHeight),
      width: pct(envelopeWidth, boxWidth),
      height: pct(1, boxHeight),
    },
    letter: {
      left: pct(letterLeft, boxWidth),
      top: pct(boxHeight - letterHeight, boxHeight),
      width: pct(letterWidth, boxWidth),
      height: pct(letterHeight, boxHeight),
    },
  };
}

function LetterWithEnvelope({ envelope }: { envelope: Envelope }) {
  const flat = flatNumber(envelope);
  const layout = letterWithEnvelopeLayout(flat);

  return (
    <div className="relative flex aspect-[4/3] w-full items-end justify-center">
      <div className="relative" style={layout.box}>
        <div className="absolute" style={layout.envelope}>
          <Image
            src={
              flat === 7 || flat === 8
                ? `/images/flat_${flat}_back.webp`
                : `/images/flat_${flat}_closed.webp`
            }
            alt=""
            fill
            sizes="(min-width: 768px) 22vw, 60vw"
            className="object-fill"
          />
        </div>
        <div className="absolute" style={layout.letter}>
          <Image
            src={`/images/flat_${flat}_letter.webp`}
            alt=""
            fill
            sizes="(min-width: 768px) 20vw, 55vw"
            className="object-fill drop-shadow-[0_2px_6px_rgba(0,0,0,0.12)]"
          />
        </div>
      </div>
    </div>
  );
}

export function CardGallery() {
  const { t, locale, envelopeCopy } = useLocale();
  const [stepIndex, setStepIndex] = useState(0);
  const searchParams = useSearchParams();
  const [showAll, setShowAll] = useState(searchParams.get("view") === "all");
  const navCursorRef = useRef<HTMLImageElement>(null);
  const [detailsTitle, setDetailsTitle] = useState<string | null>(null);
  const [composeIndex, setComposeIndex] = useState<number | null>(null);
  const [symbolMenuOpen, setSymbolMenuOpen] = useState(false);
  const symbolMenuRef = useRef<HTMLDivElement>(null);
  const symbolMenuId = useId();
  const exitCompose = useCallback(() => setComposeIndex(null), []);

  useEffect(() => {
    if (!symbolMenuOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSymbolMenuOpen(false);
      }
    };
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!symbolMenuRef.current?.contains(event.target as Node)) {
        setSymbolMenuOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [symbolMenuOpen]);

  const activeIndex = Math.min(stepIndex, CAROUSEL.length - 1);
  const category =
    CATEGORIES.find((item) => item.id === CAROUSEL[activeIndex]?.categoryId) ??
    CATEGORIES[0];

  const stepBy = (delta: number) => {
    setStepIndex((current) => {
      const next = current + delta;
      if (next < 0 || next >= CAROUSEL.length) {
        return current;
      }
      return next;
    });
  };

  const moveNavCursor = (flip: boolean) => (event: PointerEvent<HTMLButtonElement>) => {
    const node = navCursorRef.current;
    if (!node) {
      return;
    }
    node.hidden = false;
    node.style.left = `${event.clientX}px`;
    node.style.top = `${event.clientY}px`;
    node.style.transform = `translate(-71px, -23px) scaleX(${flip ? -1 : 1})`;
  };

  const hideNavCursor = () => {
    if (navCursorRef.current) {
      navCursorRef.current.hidden = true;
    }
  };

  if (composeIndex != null) {
    return (
      <div className="flex h-dvh flex-col overflow-hidden">
        <PostcardStack
          initialComposeIndex={composeIndex}
          onExitCompose={exitCompose}
        />
      </div>
    );
  }

  return (
    <>
    <div
      className="card-gallery artwork-protected flex h-dvh flex-col bg-white"
      onContextMenu={preventArtworkContextMenu}
    >
      <header className="relative z-40 flex shrink-0 items-center gap-4 px-5 py-4 sm:px-8">
        <div ref={symbolMenuRef} className="relative shrink-0">
          <button
            type="button"
            className="cursor-pointer"
            aria-label={t.menu}
            aria-expanded={symbolMenuOpen}
            aria-controls={symbolMenuId}
            onClick={() => setSymbolMenuOpen((open) => !open)}
          >
            <Image
              src="/images/GF_SYMBOL.png"
              alt=""
              width={600}
              height={600}
              priority
              className="h-12 w-auto"
            />
          </button>
          {symbolMenuOpen ? (
            <div
              id={symbolMenuId}
              role="menu"
              className="absolute top-full left-0 z-50 mt-2 w-56 border-2 border-[#fe0000] bg-[#f7f4f0] bg-[length:1600px_auto] bg-[position:center_18%] bg-no-repeat"
              style={{ backgroundImage: "url('/images/paper_texture_1.jpg')" }}
            >
              <button
                type="button"
                role="menuitem"
                aria-current={!showAll ? "page" : undefined}
                className={`font-display block w-full cursor-pointer border-b-2 border-[#fe0000] px-6 py-2.5 text-center text-sm tracking-[0.04em] hover:bg-black/5 ${
                  showAll ? "text-black" : "text-[#fe0000]"
                }`}
                onClick={() => {
                  setShowAll(false);
                  setSymbolMenuOpen(false);
                }}
              >
                {t.menuSendLetter}
              </button>
              <Link
                role="menuitem"
                href="/"
                className="font-display block border-b-2 border-[#fe0000] px-6 py-2.5 text-center text-sm tracking-[0.04em] text-black hover:bg-black/5"
                onClick={() => setSymbolMenuOpen(false)}
              >
                {t.landingService}
              </Link>
              <Link
                role="menuitem"
                href="/?view=story"
                className="font-display block border-b-2 border-[#fe0000] px-6 py-2.5 text-center text-sm tracking-[0.04em] text-black hover:bg-black/5"
                onClick={() => setSymbolMenuOpen(false)}
              >
                {t.landingStory}
              </Link>
              <button
                type="button"
                role="menuitem"
                aria-current={showAll ? "page" : undefined}
                className={`font-display block w-full cursor-pointer px-6 py-2.5 text-center text-sm tracking-[0.04em] hover:bg-black/5 ${
                  showAll ? "text-[#fe0000]" : "text-black"
                }`}
                onClick={() => {
                  setShowAll(true);
                  setSymbolMenuOpen(false);
                }}
              >
                {t.viewAll}
              </button>
            </div>
          ) : null}
        </div>
        <nav
          className="flex min-w-0 flex-1 items-center justify-center gap-x-5 gap-y-2 overflow-x-auto"
          aria-label="Card categories"
        >
          {CATEGORIES.map((item) => {
            const selected = !showAll && item.id === category.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`font-display shrink-0 cursor-pointer text-sm tracking-[0.02em] whitespace-nowrap transition-colors ${
                  selected
                    ? "text-[#ec0000]"
                    : "text-neutral-400 hover:text-neutral-700"
                }`}
                aria-pressed={selected}
                onClick={() => {
                  setShowAll(false);
                  const next = firstStepOf(item.id);
                  if (next >= 0) {
                    setStepIndex(next);
                  }
                }}
              >
                {categoryLabel(item.id, t)}
              </button>
            );
          })}
          <button
            type="button"
            className={`font-display shrink-0 cursor-pointer text-sm tracking-[0.02em] whitespace-nowrap transition-colors ${
              showAll
                ? "text-[#ec0000]"
                : "text-neutral-400 hover:text-neutral-700"
            }`}
            aria-pressed={showAll}
            onClick={() => setShowAll(true)}
          >
            {t.viewAll}
          </button>
        </nav>
      </header>

      {showAll ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ul className="mx-auto grid max-w-6xl grid-cols-1 gap-x-12 gap-y-14 px-8 pt-10 pb-20 sm:grid-cols-2 md:grid-cols-3 md:px-12">
            {envelopesFor(ALL_GRID_ORDER).map((envelope) => {
              const copy = envelopeCopy(envelope);
              return (
                <li key={envelope.title}>
                  <button
                    type="button"
                    className="flex w-full cursor-pointer flex-col items-center text-center"
                    onClick={() => {
                      if (isSmallScreen()) {
                        return;
                      }
                      const indexInAll = ENVELOPES.indexOf(envelope);
                      if (indexInAll >= 0) {
                        setComposeIndex(indexInAll);
                      }
                    }}
                  >
                    <LetterWithEnvelope envelope={envelope} />
                    <p className="mt-5 text-sm tracking-[0.04em] text-[#ec0000] uppercase">
                      {copy.title}
                    </p>
                    <p className="mt-1.5 text-xs text-neutral-700">{copy.subtitle}</p>
                  </button>
                </li>
              );
            })}
          </ul>
          <Footer />
        </div>
      ) : (
      <div className="relative min-h-0 flex-1 [container-type:inline-size]">
        <button
          type="button"
          className="gallery-cursor-prev absolute inset-y-0 left-0 z-0 w-1/2"
          aria-label="Previous card"
          onClick={() => stepBy(-1)}
          onPointerMove={moveNavCursor(true)}
          onPointerLeave={hideNavCursor}
        />
        <button
          type="button"
          className="gallery-cursor-next absolute inset-y-0 right-0 z-0 w-1/2"
          aria-label="Next card"
          onClick={() => stepBy(1)}
          onPointerMove={moveNavCursor(false)}
          onPointerLeave={hideNavCursor}
        />
        <img
          ref={navCursorRef}
          src="/images/arrow.svg"
          alt=""
          aria-hidden
          width={71}
          height={43}
          hidden
          className="pointer-events-none fixed z-[70] [transform-origin:71px_23px]"
        />
        <div className="pointer-events-none relative z-10 flex h-full items-end overflow-hidden pb-10">
          <div
            className="flex items-end"
            style={{
              gap: ROW_GAP,
              marginLeft: "50%",
              transform: rowShift(activeIndex),
              transition: `transform 700ms ${OPEN_EASE}`,
            }}
          >
            {CAROUSEL.map(({ categoryId, envelope }, index) => {
              const isActive = index === activeIndex;
              const copy = envelopeCopy(envelope);
              const arcText = arcMeanings(
                getViewDetailsCopy(envelope.title, locale)?.meanings ?? "",
              );

              return (
                <div
                  key={`${categoryId}-${index}`}
                  className="flex shrink-0 items-end justify-center"
                  style={{
                    width: `calc${SLOT}`,
                    zIndex: isActive ? 20 : 0,
                  }}
                >
                  <div
                    className="relative"
                    style={{
                      height: isActive
                        ? "var(--envelope-center-height)"
                        : "var(--envelope-side-height)",
                      transition: `height 700ms ${OPEN_EASE}`,
                    }}
                  >
                    <div
                      className="group pointer-events-auto h-full cursor-default [&_*]:pointer-events-none [&_button]:pointer-events-auto [&_button]:cursor-default"
                      aria-current={isActive ? "true" : undefined}
                      aria-label={copy.title}
                    >
                      <EnvelopeVisual
                        envelope={envelope}
                        priority={isActive}
                        eager
                        isCarouselActive
                        isLoopResetting
                      />
                    </div>
                    {isActive ? (
                      <div className="pointer-events-none absolute bottom-[4%] left-1/2 z-30 w-[78%] -translate-x-1/2">
                        <div className="relative aspect-[845/385] bg-white bg-[url('/images/paper_texture_1.jpg')] bg-[length:100%_100%] bg-center bg-no-repeat text-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]">
                          <div className="absolute inset-x-[10%] top-[18%] flex flex-col items-center">
                            <div className="-translate-y-3">
                              <MeaningArc text={arcText} />
                            </div>
                            <p className="text-lg tracking-[0.04em] text-[#ec0000] uppercase">
                              {copy.title}
                            </p>
                            <p className="mt-1 text-sm text-neutral-500">{copy.subtitle}</p>
                          </div>
                          <div className="absolute inset-x-[4%] top-[76%] flex h-[17%] items-center text-sm text-neutral-900">
                            <button
                              type="button"
                              className="pointer-events-auto h-full flex-1 cursor-pointer tracking-[0.02em] hover:text-[#ec0000]"
                              onClick={() => setDetailsTitle(envelope.title)}
                            >
                              {t.viewDetails}
                            </button>
                            <button
                              type="button"
                              className="pointer-events-auto h-full flex-1 cursor-pointer tracking-[0.02em] hover:text-[#ec0000] max-md:cursor-not-allowed max-md:opacity-40"
                              onClick={() => {
                                if (isSmallScreen()) {
                                  return;
                                }
                                const indexInAll = ENVELOPES.indexOf(envelope);
                                if (indexInAll >= 0) {
                                  setComposeIndex(indexInAll);
                                }
                              }}
                            >
                              {t.sendCard}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      )}

      <ViewDetailsModal
        open={detailsTitle != null}
        envelopeTitle={detailsTitle ?? ""}
        onClose={() => setDetailsTitle(null)}
      />
    </div>
    {showAll ? null : <Footer />}
    </>
  );
}
