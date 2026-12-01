"use client";

import {
  useEffect,
  useRef,
  type ReactNode,
} from "react";

import {
  AnimatePresence,
  motion,
} from "motion/react";

import {
  useAccessibleMotion,
} from "@/hooks/useAccessibleMotion";

import type {
  OnboardingStepId,
} from "@/types/onboarding";

interface OnboardingTransitionProps {
  children: ReactNode;

  step: OnboardingStepId;

  direction: number;
}

export default function OnboardingTransition({
  children,
  step,
  direction,
}: OnboardingTransitionProps) {
  const reduceMotion = useAccessibleMotion();

  const contentRef =
    useRef<HTMLDivElement>(null);

  useEffect(() => {
    const heading =
      contentRef.current?.querySelector<HTMLElement>(
        "#onboarding-step-title"
      );

    heading?.focus({
      preventScroll: true,
    });

    window.scrollTo({
      top: 0,
      behavior: "instant",
    });
  }, [step]);

  const distance =
    reduceMotion ? 0 : 20;

  const variants = {
    enter: (navigationDirection: number) => ({
      opacity: reduceMotion ? 1 : 0,

      x:
        navigationDirection > 0
          ? distance
          : -distance,
    }),

    center: {
      opacity: 1,
      x: 0,
    },

    exit: (navigationDirection: number) => ({
      opacity: reduceMotion ? 1 : 0,

      x:
        navigationDirection > 0
          ? -distance
          : distance,
    }),
  };

  return (
    <div
      ref={contentRef}
      className="min-w-0 flex-1"
    >
      <AnimatePresence
        mode="wait"
        initial={false}
        custom={direction}
      >
        <motion.div
          key={step}
          custom={direction}
          variants={variants}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{
            duration: reduceMotion ? 0 : 0.18,
            ease: "easeOut",
          }}
          onAnimationComplete={() => {
            const heading =
              contentRef.current?.querySelector<HTMLElement>(
                "#onboarding-step-title"
              );

            heading?.focus({
              preventScroll: true,
            });
          }}
          className="min-w-0"
        >
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}