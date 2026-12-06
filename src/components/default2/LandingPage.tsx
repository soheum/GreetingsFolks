"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "../Button";
import { PaperRoll, type PaperRollHandle } from "./PaperRoll";
import { EnvelopeVisual } from "./PostcardStack";
import { ENVELOPES, type Envelope } from "@/data/envelopes";
import { useLocale } from "@/lib/locale";
import { preventArtworkContextMenu } from "@/lib/artwork-protection";

const SIDE_HEIGHT = "var(--envelope-side-height)";
const ROW_GAP = "0.4rem";
const MARQUEE_COPIES = 3;
const MARQUEE_SECONDS_PER_ENVELOPE = 16;

function envelopeKey(envelope: Envelope) {
  return envelope.src ?? envelope.layers?.[0].src ?? envelope.alt;
}

function envelopeWidth(envelope: Envelope) {
  return `(${SIDE_HEIGHT} * ${envelope.width} / ${envelope.height})`;
}

/** Width of one full set of envelopes, including the gap after each one. */
function envelopeSetWidth() {
  const parts = ENVELOPES.map(
    (envelope) => `${envelopeWidth(envelope)} + ${ROW_GAP}`,
  );
  return `calc(${parts.join(" + ")})`;
}

function EnvelopeMarquee() {
  return (
    <div
      className="envelope-marquee absolute left-0 top-0 flex w-max items-start"
      style={
        {
          gap: ROW_GAP,
          "--marquee-distance": envelopeSetWidth(),
          "--marquee-duration": `${ENVELOPES.length * MARQUEE_SECONDS_PER_ENVELOPE}s`,
        } as CSSProperties
      }
    >
      {Array.from({ length: ENVELOPES.length * MARQUEE_COPIES }, (_, index) => {
        const envelope = ENVELOPES[index % ENVELOPES.length];
        const isFirstCopy = index < ENVELOPES.length;

        return (
          <div
            key={`${index}-${envelopeKey(envelope)}`}
            className="relative shrink-0"
            style={{ height: SIDE_HEIGHT }}
            aria-hidden={!isFirstCopy}
          >
            <EnvelopeVisual
              envelope={envelope}
              eager={isFirstCopy}
              isCarouselActive={false}
              peekFromTop
            />
          </div>
        );
      })}
    </div>
  );
}

function LanguageSwitcher({
  className = "",
  onSelect,
}: {
  className?: string;
  onSelect?: () => void;
}) {
  const { locale, setLocale } = useLocale();

  return (
    <div
      className={`flex items-center justify-center gap-2 ${className}`.trim()}
      role="group"
      aria-label="Language"
    >
      <button
        type="button"
        className={`font-display cursor-pointer text-base tracking-[0.05em] uppercase transition-colors ${
          locale === "ko"
            ? "font-normal text-[#ec0000]"
            : "font-normal text-neutral-900 hover:text-red-600"
        }`}
        aria-pressed={locale === "ko"}
        onClick={() => {
          setLocale("ko");
          onSelect?.();
        }}
      >
        한국어
      </button>
      <span aria-hidden className="text-base text-neutral-400">
        /
      </span>
      <button
        type="button"
        className={`font-display cursor-pointer text-base tracking-[0.05em] uppercase transition-colors ${
          locale === "en"
            ? "font-normal text-[#ec0000]"
            : "font-normal text-neutral-900 hover:text-red-600"
        }`}
        aria-pressed={locale === "en"}
        onClick={() => {
          setLocale("en");
          onSelect?.();
        }}
      >
        EN
      </button>
    </div>
  );
}

type LandingView = "service" | "story";

const UNROLL_MS = 1600;
const ROLL_UP_MS = 1100;

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function easeInOut(amount: number) {
  return amount < 0.5
    ? 2 * amount * amount
    : 1 - ((-2 * amount + 2) ** 2) / 2;
}

export function LandingPage() {
  const { locale, t } = useLocale();
  const searchParams = useSearchParams();
  const [menuOpen, setMenuOpen] = useState(false);
  const [symbolMenuOpen, setSymbolMenuOpen] = useState(false);
  const symbolMenuRef = useRef<HTMLDivElement>(null);
  const symbolMenuId = useId();
  const [landingView, setLandingView] = useState<LandingView>(
    searchParams.get("view") === "story" ? "story" : "service",
  );
  const [shownView, setShownView] = useState(landingView);
  const [rollProgress, setRollProgress] = useState(1);
  const shownViewRef = useRef(landingView);
  const progressRef = useRef(rollProgress);
  const paperRef = useRef<PaperRollHandle>(null);
  const animRef = useRef(0);
  const queueRef = useRef<LandingView | null>(null);
  const rollingRef = useRef(false);
  const menuId = useId();

  const paintProgress = useCallback((value: number) => {
    progressRef.current = value;
    paperRef.current?.setProgress(value);
  }, []);

  const commitProgress = useCallback((value: number) => {
    progressRef.current = value;
    paperRef.current?.setProgress(value);
    setRollProgress(value);
  }, []);

  const animateRoll = useCallback(
    (to: number, durationMs: number) => {
      cancelAnimationFrame(animRef.current);
      const from = progressRef.current;
      const start = performance.now();

      return new Promise<void>((resolve) => {
        const tick = (now: number) => {
          const amount = Math.min(1, (now - start) / durationMs);
          const value = from + (to - from) * easeInOut(amount);
          if (amount < 1) {
            paintProgress(value);
            animRef.current = requestAnimationFrame(tick);
          } else {
            commitProgress(to);
            resolve();
          }
        };
        animRef.current = requestAnimationFrame(tick);
      });
    },
    [commitProgress, paintProgress],
  );

  useLayoutEffect(() => {
    if (locale !== "ko") {
      return;
    }

    if (prefersReducedMotion()) {
      commitProgress(0);
      return;
    }

    paintProgress(1);
    void animateRoll(0, UNROLL_MS);

    return () => cancelAnimationFrame(animRef.current);
  }, [animateRoll, commitProgress, locale, paintProgress]);

  const runViewQueue = useCallback(async () => {
    if (rollingRef.current) {
      return;
    }

    rollingRef.current = true;
    try {
      while (queueRef.current && queueRef.current !== shownViewRef.current) {
        const target = queueRef.current;
        queueRef.current = null;
        await animateRoll(1, ROLL_UP_MS);
        const next = queueRef.current ?? target;
        queueRef.current = null;
        shownViewRef.current = next;
        setShownView(next);
        await animateRoll(0, UNROLL_MS);
      }
    } finally {
      rollingRef.current = false;
      if (queueRef.current && queueRef.current !== shownViewRef.current) {
        void runViewQueue();
      }
    }
  }, [animateRoll]);

  const selectLandingView = useCallback(
    (next: LandingView) => {
      setLandingView(next);

      if (locale !== "ko" || prefersReducedMotion()) {
        shownViewRef.current = next;
        setShownView(next);
        commitProgress(0);
        return;
      }

      if (next === shownViewRef.current && !rollingRef.current) {
        return;
      }

      queueRef.current = next;
      void runViewQueue();
    },
    [commitProgress, locale, runViewQueue],
  );

  useEffect(() => {
    if (!symbolMenuOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSymbolMenuOpen(false);
      }
    };
    const onPointerDown = (event: PointerEvent) => {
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

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const posters =
    locale === "ko"
      ? {
          how: {
            src: "/images/how_to_korean.jpeg",
            alt: "안녕하세요, 친애하는 친구들 — 그리팅스 포크스 이용방법",
            width: 2548,
            height: 3261,
          },
          about: {
            src: "/images/about_us_korean.jpeg",
            alt: "그리팅스 포크스 — 소흠과 지혜의 편지",
            width: 2548,
            height: 3261,
          },
        }
      : {
          how: {
            src: "/How_English.webp",
            alt: "Hello, dear friends — how GREETINGS FOLKs works",
            width: 2548,
            height: 2200,
          },
          about: {
            src: "/Aboutus_English.webp",
            alt: "GREETINGS FOLKs — a letter from Soheum and Jihye",
            width: 2548,
            height: 2700,
          },
        };

  return (
    <div
      className="default2-landing relative min-h-dvh bg-white overscroll-x-none"
      onContextMenu={preventArtworkContextMenu}
    >
      <div
        className={
          locale === "ko" ? "relative z-40" : "absolute inset-x-0 top-0 z-40"
        }
      >
        <header className="relative flex items-center justify-between px-5 py-4 sm:px-8">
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
                <Link
                  role="menuitem"
                  href="/cards"
                  className="font-display block border-b-2 border-[#fe0000] px-6 py-2.5 text-center text-sm tracking-[0.04em] text-black hover:bg-black/5"
                  onClick={() => setSymbolMenuOpen(false)}
                >
                  {t.menuSendLetter}
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  aria-current={landingView === "service" ? "page" : undefined}
                  className={`font-display block w-full cursor-pointer border-b-2 border-[#fe0000] px-6 py-2.5 text-center text-sm tracking-[0.04em] hover:bg-black/5 ${
                    landingView === "service" ? "text-[#fe0000]" : "text-black"
                  }`}
                  onClick={() => {
                    selectLandingView("service");
                    setSymbolMenuOpen(false);
                  }}
                >
                  {t.landingService}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  aria-current={landingView === "story" ? "page" : undefined}
                  className={`font-display block w-full cursor-pointer border-b-2 border-[#fe0000] px-6 py-2.5 text-center text-sm tracking-[0.04em] hover:bg-black/5 ${
                    landingView === "story" ? "text-[#fe0000]" : "text-black"
                  }`}
                  onClick={() => {
                    selectLandingView("story");
                    setSymbolMenuOpen(false);
                  }}
                >
                  {t.landingStory}
                </button>
                <Link
                  role="menuitem"
                  href="/cards?view=all"
                  className="font-display block px-6 py-2.5 text-center text-sm tracking-[0.04em] text-black hover:bg-black/5"
                  onClick={() => setSymbolMenuOpen(false)}
                >
                  {t.viewAll}
                </Link>
              </div>
            ) : null}
          </div>

          <div className="hidden md:block">
            <LanguageSwitcher />
          </div>

          <button
            type="button"
            className="relative flex h-10 w-10 items-center justify-center md:hidden"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls={menuId}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Image
              src="/Hamburger.svg"
              alt=""
              aria-hidden
              width={24}
              height={24}
              className="h-6 w-6"
            />
          </button>
        </header>

        <p
          role="status"
          className="bg-[#ec0000] px-4 py-2.5 text-center text-sm leading-snug whitespace-pre-line text-white md:hidden"
        >
          {t.desktopOnlyBanner}
        </p>
      </div>

      {menuOpen ? (
        <div
          id={menuId}
          className="fixed inset-0 z-50 flex flex-col bg-white md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          <div className="relative flex w-full shrink-0 items-center justify-end px-5 py-4 sm:px-8">
            <button
              type="button"
              className="relative flex h-10 w-10 items-center justify-center"
              aria-label="Close menu"
              onClick={() => setMenuOpen(false)}
            >
              <Image
                src="/Hamburger.svg"
                alt=""
                aria-hidden
                width={24}
                height={24}
                className="h-6 w-6"
              />
            </button>
          </div>
          <div className="flex flex-1 flex-col items-start gap-8 px-6 pb-10 pt-8">
            <LanguageSwitcher onSelect={() => setMenuOpen(false)} />
          </div>
        </div>
      ) : null}

      {locale === "ko" ? (
        <div className="mx-auto w-full max-w-[960px] px-4 pt-4 pb-16 sm:px-8">
          <div className="relative pl-[20%]">
            <div
              className="relative"
              style={{
                aspectRatio: `${
                  shownView === "service" ? posters.how.width : posters.about.width
                } / ${
                  shownView === "service" ? posters.how.height : posters.about.height
                }`,
              }}
            >
              <div
                className="group absolute origin-center"
                style={{ left: "-50%", top: "24%", width: "91%", transform: "rotate(-9deg)" }}
              >
                <div className="relative" style={{ perspective: "800px" }}>
                  <Image
                    src="/images/red_envelope_inside.webp"
                    alt=""
                    width={3822}
                    height={2646}
                    priority
                    sizes="(min-width: 960px) 820px, 90vw"
                    className="h-auto w-full"
                  />
                  <div
                    className="absolute -top-[5%] left-0 w-full origin-top transition-transform duration-700 ease-out motion-safe:group-hover:rotate-x-[62deg] motion-safe:group-hover:drop-shadow-[0_14px_10px_rgba(0,0,0,0.22)]"
                    style={{ transformStyle: "preserve-3d" }}
                  >
                    <Image
                      src="/images/red_envelope_top.webp"
                      alt=""
                      width={5771}
                      height={3120}
                      sizes="(min-width: 960px) 820px, 90vw"
                      className="h-auto w-full"
                    />
                  </div>
                </div>
              </div>
              <div className="absolute inset-0 z-[1]">
                <PaperRoll
                  ref={paperRef}
                  src={
                    shownView === "service" ? posters.how.src : posters.about.src
                  }
                  alt={
                    shownView === "service" ? posters.how.alt : posters.about.alt
                  }
                  width={
                    shownView === "service"
                      ? posters.how.width
                      : posters.about.width
                  }
                  height={
                    shownView === "service"
                      ? posters.how.height
                      : posters.about.height
                  }
                  progress={rollProgress}
                />
              </div>
            </div>
          </div>
          {shownView === "service" ? (
            <div className="mt-10 flex flex-col items-center">
              <Button variant="primary" href="/cards">
                {t.landingCta}
              </Button>
            </div>
          ) : null}
        </div>
      ) : landingView === "service" ? (
        <div key="service" className="relative">
          <Image
            src={posters.how.src}
            alt={posters.how.alt}
            width={posters.how.width}
            height={posters.how.height}
            priority
            sizes="100vw"
            className="relative z-0 h-auto w-full"
          />
          {/* Negative margin % is relative to width; 7% of width ≈ 8% of the image height, just below "[0/20]". */}
          <div className="relative z-20 -mt-[7%] flex flex-col items-center gap-6">
            <Button variant="primary" href="/cards">
              {t.landingCta}
            </Button>
            <div className="pointer-events-none relative h-[12vh] w-full overflow-hidden">
              <EnvelopeMarquee />
            </div>
          </div>
        </div>
      ) : (
        <Image
          key="story"
          src={posters.about.src}
          alt={posters.about.alt}
          width={posters.about.width}
          height={posters.about.height}
          sizes="100vw"
          className="h-auto w-full"
        />
      )}
    </div>
  );
}
