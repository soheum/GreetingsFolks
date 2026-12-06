"use client";

import { Suspense } from "react";
import { CardGallery } from "@/components/default2/CardGallery";
import { LocaleProvider } from "@/lib/locale";

export default function CardsPage() {
  return (
    <LocaleProvider defaultLocale="ko">
      <Suspense fallback={null}>
        <CardGallery />
      </Suspense>
    </LocaleProvider>
  );
}
