"use client";

import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from "react";

const PAPER = "#f3f0e8";
const STEP_MS = 900;
const STEP_GAP_MS = 140;

type FoldName = "middle" | "bottom";

export type TriFoldHandle = {
  /** Drop the middle third, then the bottom third. */
  open: () => Promise<void>;
  /** Fold the bottom third up, then fold both up to the top. */
  close: () => Promise<void>;
  /** Show the sheet flat, with no animation. */
  showFlat: () => void;
};

type TriFoldProps = {
  src: string;
  alt: string;
};

export const TriFold = forwardRef<TriFoldHandle, TriFoldProps>(function TriFold({ src, alt }, ref) {
  const middleRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const middleFold = useRef(1);
  const bottomFold = useRef(1);
  const frameRef = useRef(0);
  const runRef = useRef(0);

  const apply = () => {
    const middle = middleRef.current;
    const bottom = bottomRef.current;
    if (middle) {
      middle.style.transform = `translateZ(${middleFold.current * 2}px) rotateX(${middleFold.current * 180}deg)`;
    }
    if (bottom) {
      bottom.style.transform = `translateZ(${bottomFold.current * 2}px) rotateX(${bottomFold.current * 180}deg)`;
    }
  };

  useLayoutEffect(() => {
    apply();
  });

  const tween = (name: FoldName, to: number, durationMs: number) => {
    const store = name === "middle" ? middleFold : bottomFold;
    const from = store.current;
    const run = runRef.current;
    const start = performance.now();

    return new Promise<void>((resolve) => {
      const tick = (now: number) => {
        if (run !== runRef.current) {
          resolve();
          return;
        }
        const amount = Math.min(1, (now - start) / durationMs);
        store.current = from + (to - from) * easeInOut(amount);
        apply();
        if (amount < 1) {
          frameRef.current = requestAnimationFrame(tick);
        } else {
          store.current = to;
          apply();
          resolve();
        }
      };
      frameRef.current = requestAnimationFrame(tick);
    });
  };

  const pause = (ms: number, run: number) =>
    new Promise<void>((resolve) => {
      window.setTimeout(() => resolve(), ms);
      if (run !== runRef.current) resolve();
    });

  useImperativeHandle(ref, () => ({
    async open() {
      cancelAnimationFrame(frameRef.current);
      const run = (runRef.current += 1);
      await tween("middle", 0, STEP_MS);
      if (run !== runRef.current) return;
      await pause(STEP_GAP_MS, run);
      if (run !== runRef.current) return;
      await tween("bottom", 0, STEP_MS);
    },
    async close() {
      cancelAnimationFrame(frameRef.current);
      const run = (runRef.current += 1);
      await tween("bottom", 1, STEP_MS);
      if (run !== runRef.current) return;
      await pause(STEP_GAP_MS, run);
      if (run !== runRef.current) return;
      await tween("middle", 1, STEP_MS);
    },
    showFlat() {
      cancelAnimationFrame(frameRef.current);
      runRef.current += 1;
      middleFold.current = 0;
      bottomFold.current = 0;
      apply();
    },
  }));

  return (
    <div className="relative h-full w-full" style={{ perspective: "1400px" }} role="img" aria-label={alt}>
      <Face src={src} position="top" className="inset-x-0 top-0 z-[1] h-1/3" />
      <div
        ref={middleRef}
        className="absolute inset-x-0 top-1/3 z-[3] h-1/3 origin-top"
        style={{ transform: "rotateX(180deg)", transformStyle: "preserve-3d" }}
      >
        <div
          ref={bottomRef}
          className="absolute inset-x-0 top-full z-[2] h-full origin-top"
          style={{ transform: "rotateX(180deg)", transformStyle: "preserve-3d" }}
        >
          <Face src={src} position="bottom" className="inset-0" />
          <PaperBack />
        </div>
        <Face src={src} position="middle" className="inset-0 z-[1]" />
        <PaperBack className="z-[3]" />
      </div>
    </div>
  );
});

function Face({
  src,
  position,
  className,
}: {
  src: string;
  position: "top" | "middle" | "bottom";
  className: string;
}) {
  const backgroundPosition =
    position === "top" ? "center top" : position === "middle" ? "center center" : "center bottom";

  return (
    <div
      className={`absolute ${className}`}
      style={{
        backgroundImage: `url("${src}")`,
        backgroundSize: "100% 300%",
        backgroundPosition,
        backgroundRepeat: "no-repeat",
        transform: "translateZ(1px)",
        boxShadow: "0 18px 28px rgba(0, 0, 0, 0.2)",
        backfaceVisibility: "hidden",
      }}
    />
  );
}

function PaperBack({ className = "" }: { className?: string }) {
  return (
    <div
      className={`absolute inset-0 ${className}`}
      style={{
        background: PAPER,
        transform: "rotateX(180deg) translateZ(1px)",
        boxShadow: "0 18px 28px rgba(0, 0, 0, 0.2)",
        backfaceVisibility: "hidden",
      }}
    >
      <div
        className="absolute inset-x-0 top-0 h-4"
        style={{
          background: "linear-gradient(to bottom, rgba(80,60,40,0.16), transparent)",
        }}
      />
    </div>
  );
}

function easeInOut(amount: number) {
  return amount < 0.5 ? 2 * amount * amount : 1 - (-2 * amount + 2) ** 2 / 2;
}
