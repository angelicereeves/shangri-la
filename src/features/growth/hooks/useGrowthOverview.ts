"use client";

import { useMemo } from "react";
import { usePracticeDay } from "./usePracticeDay";

import {
  useGrowthMutationContext,
} from "../providers/GrowthMutationProvider";

import { useGrowthSkills } from "./useGrowthSkills";
import { useGrowthLearning } from "./useGrowthLearning";
import { useGrowthPractice } from "./useGrowthPractice";
import { useGrowthPaths } from "./useGrowthPaths";
import { useGrowthPersonal } from "./useGrowthPersonal";
import { useGrowthCareer } from "./useGrowthCareer";

import {
  getLearningStatistics,
} from "../shared/learningPresentation";

import {
  getPracticeStatistics,
} from "../shared/practicePresentation";

import {
  getPathStatistics,
} from "../shared/pathPresentation";

import {
  getPersonalStatistics,
} from "../shared/personalPresentation";

import {
  getCareerStatistics,
} from "../shared/careerPresentation";

import {
  getOverviewSkillAnalytics,
  getOverviewPracticeActivity,
  getOverviewPracticedSkills,
  getOverviewCareerReadiness,
} from "../shared/overviewAnalytics";

export function useGrowthOverview() {
  const { refreshRevision } =
    useGrowthMutationContext();

  const skills = useGrowthSkills({
    archive: "all",
    refreshRevision,
  });

  const learning = useGrowthLearning({
    archive: "all",
    refreshRevision,
  });

  const practice = useGrowthPractice({
    status: "all",
    refreshRevision,
  });

  const paths = useGrowthPaths({
    archive: "all",
    refreshRevision,
  });

  const personal = useGrowthPersonal({
    archive: "all",
    refreshRevision,
  });

  const career = useGrowthCareer({
    archive: "all",
    status: "all",
    refreshRevision,
  });

  const skillAnalytics = useMemo(
    () => skills.data
      ? getOverviewSkillAnalytics(skills.data)
      : null,
    [skills.data],
  );

  const learningAnalytics = useMemo(
    () => learning.data
      ? getLearningStatistics(learning.data)
      : null,
    [learning.data],
  );

  const now = usePracticeDay(practice.data ?? undefined);
  const practiceAnalytics = useMemo(() => {
    if (!practice.data) return null;

    return {
      ...getPracticeStatistics(practice.data, now),

      activity:
        getOverviewPracticeActivity(
          practice.data,
          now,
        ),
    };
  }, [practice.data, now]);

  const practicedSkills = useMemo(
    () => practice.data && skills.data
      ? getOverviewPracticedSkills(
          practice.data,
          skills.data,
        )
      : null,
    [practice.data, skills.data],
  );

  const pathAnalytics = useMemo(
    () => paths.data
      ? getPathStatistics(paths.data)
      : null,
    [paths.data],
  );

  const personalAnalytics = useMemo(
    () => personal.data
      ? getPersonalStatistics(personal.data)
      : null,
    [personal.data],
  );

  const careerAnalytics = useMemo(
    () => career.data
      ? getCareerStatistics(
          career.data.directions,
          career.data.roles,
          career.data.history,
        )
      : null,
    [career.data],
  );

  const careerReadiness = useMemo(
    () => career.data && skills.data
      ? getOverviewCareerReadiness(
          career.data.roles,
          skills.data,
        )
      : null,
    [career.data, skills.data],
  );

  const queries = [
    { label: "Skills", query: skills },
    { label: "Learning", query: learning },
    { label: "Practice", query: practice },
    { label: "Development paths", query: paths },
    { label: "Personal development", query: personal },
    { label: "Career development", query: career },
  ];

  const loading = queries.some(
    ({ query }) => query.loading,
  );

  const refreshing = queries.some(
    ({ query }) => query.isRefreshing,
  );

  const ready = queries.every(
    ({ query }) => query.isReady,
  );

  const errors = queries.flatMap(
    ({ label, query }) =>
      query.error
        ? [{
            label,
            message: query.error,
            retry: query.refresh,
          }]
        : [],
  );

  function refreshAll() {
    for (const { query } of queries) {
      query.refresh();
    }
  }

  return {
    loading,
    refreshing,
    ready,
    errors,
    refreshAll,

    sources: {
      skills,
      learning,
      practice,
      paths,
      personal,
      career,
    },

    analytics: {
      skills: skillAnalytics,
      learning: learningAnalytics,
      practice: practiceAnalytics,
      practicedSkills,
      paths: pathAnalytics,
      personal: personalAnalytics,
      career: careerAnalytics,
      careerReadiness,
    },
  };
}

export type GrowthOverviewData =
  ReturnType<typeof useGrowthOverview>;
