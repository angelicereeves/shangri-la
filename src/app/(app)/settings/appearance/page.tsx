"use client";

import { useEffect, useState } from "react";

import Link from "next/link";

import {
  ArrowLeft,
  Palette,
  Check,
  RotateCcw,
  LoaderCircle,
  Sparkles,
  Accessibility,
} from "lucide-react";

import PageHeader from "@/components/layout/PageHeader";

import { useTheme } from "@/hooks/useTheme";

import {
  themes,
  type ThemeId,
} from "@/config/themes";

import { ROUTES } from "@/config/routes";

export default function AppearanceSettingsPage() {
  const {
    activeTheme,
    activeThemeId,
    savedThemeId,
    isPreviewing,
    reducedMotion,
    saving,
    previewTheme,
    cancelPreview,
    saveTheme,
    saveReducedMotion,
  } = useTheme();

  const [error, setError] = useState<string | null>(null);

  const [success, setSuccess] = useState<string | null>(null);

  const [savingMotion, setSavingMotion] = useState(false);

  const hasChanges = activeThemeId !== savedThemeId;

  const busy = saving || savingMotion;

  useEffect(() => {
    return () => {
      cancelPreview();
    };
  }, [cancelPreview]);

  function handleThemeSelect(themeId: ThemeId) {
    if (busy) {
      return;
    }

    setError(null);
    setSuccess(null);

    previewTheme(themeId);
  }

  async function handleSaveTheme() {
    setError(null);
    setSuccess(null);

    try {
      await saveTheme(activeThemeId);

      setSuccess("Your appearance has been saved.");
    } catch {
      setError(
        "We could not save your theme. Please try again."
      );
    }
  }

  async function handleReducedMotion() {
    setError(null);
    setSuccess(null);
    setSavingMotion(true);

    try {
      await saveReducedMotion(!reducedMotion);

      setSuccess("Your motion preference has been saved.");
    } catch {
      setError(
        "We could not save your motion preference. Please try again."
      );
    } finally {
      setSavingMotion(false);
    }
  }

  function handleCancelPreview() {
    cancelPreview();
    setError(null);
    setSuccess(null);
  }

  return (
    <div className="dashboard-container py-6 sm:py-10">
      <PageHeader
        title="Your sanctuary, your style."
        eyebrow="Appearance settings"
        description="Create an environment that feels comfortable, personal and uniquely yours."
        icon={Palette}
        actions={
          <Link
            href={ROUTES.SETTINGS.ROOT}
            onClick={cancelPreview}
            className="button-secondary"
          >
            <ArrowLeft size={17} />

            Back to Settings
          </Link>
        }
      />

      {/* Current theme */}

      <section
        className="
          theme-gradient relative isolate
          overflow-hidden rounded-[2rem]
          p-7 text-white sm:p-10
        "
      >
        <div
          aria-hidden="true"
          className="
            pointer-events-none absolute
            -right-32 -top-32 size-96
            rounded-full border border-white/10
          "
        />

        <div
          aria-hidden="true"
          className="
            pointer-events-none absolute
            -right-16 -top-16 size-72
            rounded-full border border-white/10
          "
        />

        <div
          aria-hidden="true"
          className="
            pointer-events-none absolute
            -bottom-32 -left-20 size-80
            rounded-full bg-accent/10 blur-3xl
          "
        />

        <div className="relative">
          <div
            className="
              mb-6 flex size-14
              items-center justify-center
              rounded-2xl border
              border-white/15 bg-white/10
            "
          >
            <Sparkles
              size={28}
              strokeWidth={1.7}
              className="text-accent"
              aria-hidden="true"
            />
          </div>

          <p
            className="
              text-xs font-semibold uppercase
              tracking-[0.18em] text-white/70
            "
          >
            {isPreviewing
              ? "Currently previewing"
              : "Your current sanctuary"}
          </p>

          <h2 className="mt-4 text-4xl text-white sm:text-5xl">
            {activeTheme.name}
          </h2>

          <p
            className="
              mt-4 max-w-xl text-sm
              leading-7 text-white/80
              sm:text-base
            "
          >
            {activeTheme.description}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            {activeTheme.preview.map((color, index) => (
              <span
                key={`${color}-${index}`}
                className="
                  size-10 rounded-full
                  border-2 border-white/40
                  shadow-sm
                "
                style={{
                  backgroundColor: color,
                }}
                aria-hidden="true"
              />
            ))}
          </div>
        </div>
      </section>

      {/* Theme selection */}

      <section className="surface-card mt-7 p-6 sm:p-8">
        <p className="eyebrow">
          Personalize your environment
        </p>

        <h2 className="mt-3 text-2xl sm:text-3xl">
          Choose your paradise.
        </h2>

        <p className="mt-3 max-w-2xl text-sm leading-7 text-muted">
          Explore our collection of themes. Selecting a
          theme previews it throughout Shangri-La
          immediately, without changing your saved
          preferences until you choose to save.
        </p>

        {/* Theme cards */}

        <div
          className="
            mt-8 grid gap-4
            sm:grid-cols-2
            xl:grid-cols-4
          "
        >
          {themes.map((theme) => {
            const selected = activeThemeId === theme.id;

            const saved = savedThemeId === theme.id;

            return (
              <button
                key={theme.id}
                type="button"
                disabled={busy}
                aria-pressed={selected}
                onClick={() => handleThemeSelect(theme.id)}
                className={`
                  group relative flex min-w-0
                  flex-col overflow-hidden
                  rounded-2xl border-2
                  bg-surface text-left
                  transition-all duration-200
                  disabled:cursor-not-allowed
                  disabled:opacity-60

                  ${
                    selected
                      ? "border-primary shadow-md"
                      : "border-border hover:border-primary/40"
                  }
                `}
              >
                {/* Miniature dashboard preview */}

                <div
                  className="
                    relative overflow-hidden
                    rounded-t-xl p-3
                  "
                  style={{
                    backgroundColor: theme.preview[0],
                  }}
                  data-theme={theme.id}
                  aria-hidden="true"
                >
                  <div
                    className="
                      flex h-32 gap-2
                      overflow-hidden rounded-lg
                      p-2
                    "
                    style={{ backgroundColor: "var(--background)" }}
                  >
                    {/* Miniature sidebar */}

                    <div
                      className="
                        flex w-[27%] shrink-0
                        flex-col gap-2 rounded-md p-2
                      "
                      style={{
                        background: `linear-gradient(
                          160deg,
                          ${theme.preview[0]},
                          ${theme.id === "midnight" ? "#52525b" : theme.primary}
                        )`,
                      }}
                    >
                      <div
                        className="size-4 rounded-md"
                        style={{
                          backgroundColor: theme.accent,
                        }}
                      />

                      <div className="mt-1 h-1.5 rounded-full bg-white/60" />

                      <div className="h-1.5 rounded-full bg-white/25" />

                      <div className="h-1.5 rounded-full bg-white/25" />

                      <div className="h-1.5 rounded-full bg-white/25" />
                    </div>

                    {/* Miniature content */}

                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <div
                          className="h-2 w-14 rounded-full"
                          style={{
                            backgroundColor: theme.primary,
                          }}
                        />

                        <div
                          className="size-3 rounded-full"
                          style={{
                            backgroundColor: theme.secondary,
                          }}
                        />
                      </div>

                      <div
                        className="h-11 rounded-md p-2"
                        style={{
                          background: `linear-gradient(
                            135deg,
                            ${theme.id === "midnight" ? "#272727" : theme.primary},
                            ${theme.id === "midnight" ? "#52525b" : theme.secondary}
                          )`,
                        }}
                      >
                        <div className="h-1.5 w-3/4 rounded-full bg-white/80" />

                        <div className="mt-2 h-1 w-1/2 rounded-full bg-white/40" />
                      </div>

                      <div className="grid flex-1 grid-cols-2 gap-2">
                        <div
                          className="rounded-md"
                          style={{
                            backgroundColor: "var(--surface-secondary)",
                          }}
                        />

                        <div
                          className="rounded-md"
                          style={{
                            backgroundColor: "var(--primary-light)",
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {selected && (
                    <div
                      className="
                        absolute right-2 top-2
                        flex size-7 items-center
                        justify-center rounded-full
                        bg-white shadow-sm
                      "
                      style={{
                        color: theme.id === "midnight" ? "#3f3f46" : theme.primary,
                      }}
                    >
                      <Check size={17} strokeWidth={2.5} />
                    </div>
                  )}
                </div>

                {/* Theme information */}

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold">
                      {theme.name}
                    </h3>

                    {saved && (
                      <span
                        className="
                          rounded-full bg-primary-light
                          px-2 py-0.5 text-[10px]
                          font-semibold text-primary
                        "
                      >
                        Saved
                      </span>
                    )}
                  </div>

                  <p
                    className="
                      mt-2 flex-1 text-xs
                      leading-5 text-muted
                    "
                  >
                    {theme.description}
                  </p>

                  <div
                    className="mt-4 flex items-center gap-2"
                    aria-hidden="true"
                  >
                    {theme.preview.map((color, index) => (
                      <span
                        key={`${theme.id}-${index}`}
                        className="
                          size-5 rounded-full
                          border border-border
                        "
                        style={{
                          backgroundColor: color,
                        }}
                      />
                    ))}
                  </div>

                  <span
                    className={`
                      mt-4 text-xs font-semibold
                      ${
                        selected
                          ? "text-primary"
                          : "text-muted"
                      }
                    `}
                  >
                    {selected ? "Selected" : "Preview theme"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Theme actions */}

        <div
          className="
            mt-8 flex flex-wrap items-center
            justify-between gap-4
            border-t border-border pt-6
          "
        >
          <div aria-live="polite">
            {hasChanges ? (
              <p className="text-sm font-medium text-primary">
                You have unsaved appearance changes.
              </p>
            ) : (
              <p className="text-sm text-muted">
                Your selected theme is saved.
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            {isPreviewing && (
              <button
                type="button"
                onClick={handleCancelPreview}
                disabled={busy}
                className="button-secondary"
              >
                <RotateCcw size={17} />

                Cancel preview
              </button>
            )}

            <button
              type="button"
              onClick={handleSaveTheme}
              disabled={!hasChanges || busy}
              className="
                button-primary
                disabled:cursor-not-allowed
                disabled:opacity-50
              "
            >
              {saving ? (
                <LoaderCircle
                  size={17}
                  className="animate-spin"
                />
              ) : (
                <Check size={17} />
              )}

              {saving ? "Saving..." : "Save appearance"}
            </button>
          </div>
        </div>
      </section>

      {/* Accessibility preferences */}

      <section className="surface-card mt-7 p-6 sm:p-8">
        <div className="flex items-center gap-4">
          <div
            className="
              flex size-12 shrink-0
              items-center justify-center
              rounded-2xl bg-primary-light
              text-primary
            "
          >
            <Accessibility
              size={25}
              strokeWidth={1.7}
              aria-hidden="true"
            />
          </div>

          <div>
            <p className="eyebrow">
              Accessibility
            </p>

            <h2 className="mt-1 text-2xl">
              Your comfort matters.
            </h2>
          </div>
        </div>

        <div
          className="
            mt-7 flex items-center
            justify-between gap-5
            rounded-2xl
            bg-surface-secondary p-5
            sm:p-6
          "
        >
          <div>
            <h3 className="text-base font-semibold">
              Reduce motion
            </h3>

            <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
              Minimize animations and transitions
              throughout Shangri-La for a calmer
              and more comfortable experience.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-label="Reduce motion"
            aria-checked={reducedMotion}
            disabled={busy}
            onClick={handleReducedMotion}
            className={`
              relative h-7 w-12 shrink-0
              rounded-full transition-colors
              disabled:cursor-not-allowed
              disabled:opacity-50

              ${
                reducedMotion
                  ? "bg-primary-dark"
                  : "bg-muted"
              }
            `}
          >
            <span
              className={`
                absolute left-1 top-1 size-5
                rounded-full bg-white
                shadow-sm transition-transform

                ${
                  reducedMotion
                    ? "translate-x-5"
                    : "translate-x-0"
                }
              `}
            />
          </button>
        </div>

        <p className="mt-4 text-xs leading-6 text-muted">
          Shangri-La also respects your device&apos;s
          reduced-motion accessibility preferences.
        </p>
      </section>

      {/* Feedback */}

      {error && (
        <div
          role="alert"
          className="
            mt-6 rounded-xl border
            border-danger/30 bg-danger/10
            p-4 text-sm text-danger
          "
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="
            mt-6 flex items-center gap-3
            rounded-xl border border-success/20
            bg-success/10 p-4
            text-sm text-success
          "
        >
          <Check size={19} />

          {success}
        </div>
      )}

      <p
        className="
          py-12 text-center font-serif
          text-lg italic text-muted
        "
      >
        Your sanctuary should feel like home.
      </p>
    </div>
  );
}