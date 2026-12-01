import Link from "next/link";

import {
  Compass,
  ArrowLeft,
  House,
} from "lucide-react";

import Brand from "@/components/shared/Brand";

export default function NotFoundPage() {
  return (
    <div
      className="
        paradise-background flex
        min-h-dvh flex-col
        items-center justify-center
        px-5 py-12
      "
    >
      <div className="mb-10">
        <Brand showTagline />
      </div>

      <section
        className="
          elevated-card w-full max-w-xl
          p-8 text-center sm:p-12
        "
      >
        <div
          className="
            mx-auto flex size-20
            items-center justify-center
            rounded-3xl bg-primary-light
            text-primary
          "
        >
          <Compass
            size={40}
            strokeWidth={1.5}
          />
        </div>

        <p className="eyebrow mt-7">
          404 — Page not found
        </p>

        <h1 className="mt-4 text-4xl">
          A little off the path.
        </h1>

        <p
          className="
            mx-auto mt-5 max-w-sm
            text-sm leading-7 text-muted
          "
        >
          This page may have moved, may not
          exist, or may still be taking shape.
          There is plenty more to explore.
        </p>

        <div
          className="
            mt-8 flex flex-wrap
            justify-center gap-3
          "
        >
          <Link
            href="/dashboard"
            className="button-primary"
          >
            <ArrowLeft size={17} />

            Your sanctuary
          </Link>

          <Link
            href="/"
            className="button-secondary"
          >
            <House size={17} />

            Home
          </Link>
        </div>
      </section>

      <p
        className="
          mt-8 text-center font-serif
          text-lg italic text-muted
        "
      >
        Every journey has a few detours.
      </p>
    </div>
  );
}