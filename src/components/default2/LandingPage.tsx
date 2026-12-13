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
import { TriFold, type TriFoldHandle } from "./TriFold";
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

/** Wait until the sheet is flat before the send button fades in. */
const CTA_REVEAL_DELAY_MS = 500;

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type NavMotion = "rest" | "up" | "tucked" | "down";

function afterPaint() {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, 40);
  });
}

function navItemStyle(motion: NavMotion, index: number): CSSProperties {
  const origin = "top center";
  if (motion === "tucked") {
    return {
      transform: "translateY(-1.4rem) rotateX(-80deg)",
      opacity: 0,
      transformOrigin: origin,
      pointerEvents: "none",
      transition: "none",
    };
  }
  if (motion === "down") {
    return {
      transform: "translateY(0) rotateX(0deg)",
      opacity: 1,
      transformOrigin: origin,
      transition: `transform 620ms cubic-bezier(0.22, 1, 0.36, 1) ${index * 190}ms, opacity 460ms ease-out ${index * 190}ms`,
    };
  }
  return { transformOrigin: origin };
}

export function LandingPage() {
  const { locale, t } = useLocale();
  const searchParams = useSearchParams();
  const [menuOpen, setMenuOpen] = useState(false);
  const [landingView, setLandingView] = useState<LandingView>(
    searchParams.get("view") === "story" ? "story" : "service",
  );
  const [shownView, setShownView] = useState(landingView);
  const [rollProgress, setRollProgress] = useState(1);
  const [ctaHidden, setCtaHidden] = useState(true);
  const [navMotion, setNavMotion] = useState<NavMotion>("rest");
  const shownViewRef = useRef(landingView);
  const foldRef = useRef<TriFoldHandle>(null);
  const ctaTimerRef = useRef(0);
  const queueRef = useRef<LandingView | null>(null);
  const rollingRef = useRef(false);
  const menuId = useId();

  const openSheet = useCallback(async () => {
    await foldRef.current?.open();
    setRollProgress(0);
  }, []);

  const closeSheet = useCallback(async () => {
    setRollProgress(1);
    await foldRef.current?.close();
  }, []);

  const hideCta = useCallback(() => {
    window.clearTimeout(ctaTimerRef.current);
    setCtaHidden(true);
  }, []);

  const revealCta = useCallback(() => {
    window.clearTimeout(ctaTimerRef.current);
    ctaTimerRef.current = window.setTimeout(() => {
      setCtaHidden(false);
    }, CTA_REVEAL_DELAY_MS);
  }, []);

  useLayoutEffect(() => {
    if (locale !== "ko") {
      return;
    }

    if (prefersReducedMotion()) {
      foldRef.current?.showFlat();
      setRollProgress(0);
      setCtaHidden(false);
      return;
    }

    hideCta();
    void openSheet().then(revealCta);

    return () => {
      window.clearTimeout(ctaTimerRef.current);
    };
  }, [hideCta, locale, openSheet, revealCta]);

  const runViewQueue = useCallback(async () => {
    if (rollingRef.current) {
      return;
    }

    rollingRef.current = true;
    hideCta();
    try {
      while (queueRef.current && queueRef.current !== shownViewRef.current) {
        const target = queueRef.current;
        const from = shownViewRef.current;
        const switchingView = from !== target;
        queueRef.current = null;
        if (switchingView) {
          setNavMotion("up");
        }
        await closeSheet();
        const next = queueRef.current ?? target;
        queueRef.current = null;
        const dropNav = switchingView && next !== from;
        shownViewRef.current = next;
        setShownView(next);
        if (dropNav) {
          setNavMotion("tucked");
          await afterPaint();
          setNavMotion("down");
        } else if (switchingView) {
          setNavMotion("rest");
        }
        await openSheet();
        if (dropNav) {
          setNavMotion("rest");
        }
        if (!queueRef.current || queueRef.current === shownViewRef.current) {
          revealCta();
        }
      }
    } finally {
      rollingRef.current = false;
      if (queueRef.current && queueRef.current !== shownViewRef.current) {
        void runViewQueue();
      }
    }
  }, [closeSheet, hideCta, openSheet, revealCta]);

  const selectLandingView = useCallback(
    (next: LandingView) => {
      setLandingView(next);

      if (locale !== "ko" || prefersReducedMotion()) {
        shownViewRef.current = next;
        setShownView(next);
        foldRef.current?.showFlat();
        setRollProgress(0);
        setCtaHidden(false);
        return;
      }

      if (next === shownViewRef.current && !rollingRef.current) {
        return;
      }

      queueRef.current = next;
      void runViewQueue();
    },
    [locale, runViewQueue],
  );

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
      className="default2-landing relative min-h-dvh bg-white bg-[url('/images/paper_bck.webp')] bg-cover bg-center bg-no-repeat overscroll-x-none"
      onContextMenu={preventArtworkContextMenu}
    >
      <div
        className={
          locale === "ko" ? "relative z-40" : "absolute inset-x-0 top-0 z-40"
        }
      >
        <header className="relative flex items-start justify-between px-5 pt-8 pb-0 sm:px-8">
          <div className="shrink-0">
            <button
              type="button"
              aria-label="GREETINGS FOLKs"
              className="cursor-pointer border-0 bg-transparent p-0"
              onClick={() => selectLandingView("service")}
            >
              <Image
                src="/images/GF_Logotype_Stamp.png"
                alt="GREETINGS FOLKs"
                width={2157}
                height={185}
                priority
                className="h-6 w-auto"
              />
            </button>
            <nav
              aria-label={t.menu}
              className="mt-8 flex flex-col items-start gap-2.5"
              style={{
                perspective: "700px",
                transform: navMotion === "up" ? "translateY(-2.25rem)" : undefined,
                opacity: navMotion === "up" ? 0 : 1,
                pointerEvents: navMotion === "up" || navMotion === "tucked" ? "none" : undefined,
                transition:
                  navMotion === "up" ? "transform 520ms ease-in, opacity 520ms ease-in" : "none",
              }}
            >
              {[
                <button
                  key="service"
                  type="button"
                  aria-current={landingView === "service" ? "page" : undefined}
                  className={`font-display cursor-pointer text-left text-sm leading-snug tracking-[0.02em] ${
                    landingView === "service" ? "text-[#fe0000]" : "text-black hover:text-[#fe0000]"
                  }`}
                  onClick={() => selectLandingView("service")}
                >
                  {t.landingService}
                </button>,
                <Link
                  key="send"
                  href="/cards"
                  className="font-display text-left text-sm leading-snug tracking-[0.02em] text-black hover:text-[#fe0000]"
                >
                  {t.menuSendLetter}
                </Link>,
                <button
                  key="story"
                  type="button"
                  aria-current={landingView === "story" ? "page" : undefined}
                  className={`font-display cursor-pointer text-left text-sm leading-snug tracking-[0.02em] ${
                    landingView === "story" ? "text-[#fe0000]" : "text-black hover:text-[#fe0000]"
                  }`}
                  onClick={() => selectLandingView("story")}
                >
                  {t.landingStory}
                </button>,
                <Link
                  key="all"
                  href="/cards?view=all"
                  className="font-display text-left text-sm leading-snug tracking-[0.02em] text-black hover:text-[#fe0000]"
                >
                  {t.viewAll}
                </Link>,
              ].map((item, index) => (
                <div key={index} style={navItemStyle(navMotion, index)}>
                  {item}
                </div>
              ))}
            </nav>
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
        <div className="mx-auto -mt-28 w-full max-w-[960px] px-4 pb-16 sm:px-8">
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
              <button
                type="button"
                className="group absolute origin-center cursor-pointer border-0 bg-transparent p-0"
                style={{ left: "-50%", top: "24%", width: "91%", transform: "rotate(-9deg)" }}
                aria-label={shownView === "service" ? t.landingStory : t.landingService}
                onClick={() => selectLandingView(shownView === "service" ? "story" : "service")}
              >
                <div className="relative" style={{ perspective: "800px" }}>
                  <Image
                    src="/images/red_envelope_inside.webp"
                    alt=""
                    width={3822}
                    height={2646}
                    priority
                    sizes="(min-width: 960px) 820px, 90vw"
                    className="relative z-0 h-auto w-full"
                  />
                  <Image
                    src={
                      shownView === "service"
                        ? "/images/about_us_korean_inside.png"
                        : "/images/how_to_korean_inside.png"
                    }
                    alt=""
                    width={1767}
                    height={1320}
                    sizes="(min-width: 960px) 520px, 60vw"
                    className="pointer-events-none absolute z-[1] h-auto"
                    style={{ left: "17%", top: "-5%", width: "66%" }}
                  />
                  <Image
                    src="/images/red_envelope_front.webp"
                    alt=""
                    width={3829}
                    height={2644}
                    sizes="(min-width: 960px) 820px, 90vw"
                    className="pointer-events-none absolute inset-0 z-[2] h-full w-full"
                  />
                  <div
                    className="absolute -top-[5%] left-0 z-[3] w-full origin-top transition-transform duration-700 ease-out motion-safe:group-hover:rotate-x-[60deg] motion-safe:group-hover:drop-shadow-[0_14px_10px_rgba(0,0,0,0.22)]"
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
              </button>
              <div className="absolute inset-0 z-[1]">
                <TriFold
                  ref={foldRef}
                  src={
                    shownView === "service" ? posters.how.src : posters.about.src
                  }
                  alt={
                    shownView === "service" ? posters.how.alt : posters.about.alt
                  }
                />
              </div>
              {shownView === "service" ? (
                <div
                  className={`absolute inset-x-0 bottom-[35%] z-20 flex justify-center transition-opacity duration-500 ${
                    rollProgress === 0 && !ctaHidden
                      ? "opacity-100"
                      : "pointer-events-none opacity-0"
                  }`}
                >
                  <Button variant="primary" href="/cards">
                    {t.landingCta}
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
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
