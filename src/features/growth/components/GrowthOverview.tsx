"use client";

import {
  Sprout,
  Brain,
  BookOpen,
  Clock,
  Route,
  Target,
  Briefcase,
  Heart,
  RefreshCw,
  AlertCircle,
  Star,
} from "lucide-react";

import type { GrowthView } from "./GrowthNavigation";

import {
  useGrowthOverview,
} from "../hooks/useGrowthOverview";

import {
  formatPracticeDuration,
} from "../shared/practicePresentation";

import {
  getSkillProficiencyLabel,
} from "../shared/skillPresentation";

import {
  calculateOverviewPercentage,
} from "../shared/overviewAnalytics";

import {
  OverviewMetric,
  OverviewPanel,
  OverviewProgress,
  OverviewEmpty,
  OverviewUnavailable,
  OverviewSmallMetrics,
} from "./overview/OverviewComponents";

import {
  SkillDistributionChart,
  PracticeActivityChart,
  PracticedSkillsChart,
} from "./overview/OverviewCharts";

interface GrowthOverviewProps {
  onNavigate: (view: GrowthView) => void;
}

export default function GrowthOverview({
  onNavigate,
}: GrowthOverviewProps) {
  const overview = useGrowthOverview();
  const { analytics, sources } = overview;

  const skills = sources.skills.isReady
    ? analytics.skills
    : null;

  const learning = sources.learning.isReady
    ? analytics.learning
    : null;

  const practice = sources.practice.isReady
    ? analytics.practice
    : null;

  const paths = sources.paths.isReady
    ? analytics.paths
    : null;

  const personal = sources.personal.isReady
    ? analytics.personal
    : null;

  const career = sources.career.isReady
    ? analytics.career
    : null;

  const practicedSkills =
    sources.skills.isReady &&
    sources.practice.isReady
      ? analytics.practicedSkills
      : null;

  const readiness =
    sources.skills.isReady &&
    sources.career.isReady
      ? analytics.careerReadiness
      : null;

  const busy =
    overview.loading || overview.refreshing;

  return (
    <div className="min-w-0 space-y-7">
      {/* Development journey */}

      <section className="relative overflow-hidden rounded-3xl border border-primary/15 bg-primary/5 p-6 sm:p-8">
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-2xl">
            <p className="eyebrow mb-3 text-primary">
              Your development journey
            </p>

            <h2 className="text-2xl font-semibold sm:text-3xl">
              Become who you want to be.
            </h2>

            <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
              Every skill you develop, every hour you invest,
              and every intentional step forward contributes
              to the person you are becoming.
            </p>

            <p
              role="status"
              className="mt-4 text-xs font-medium text-muted"
            >
              {busy
                ? "Updating your growth overview..."
                : overview.ready
                  ? "Your growth overview is up to date"
                  : "Some development data is unavailable"}
            </p>
          </div>

          <button
            type="button"
            className="button-secondary inline-flex items-center gap-2"
            disabled={busy}
            onClick={overview.refreshAll}
          >
            <RefreshCw
              className={`h-4 w-4 ${busy ? "animate-spin" : ""}`}
              aria-hidden="true"
            />

            Refresh overview
          </button>
        </div>

        <Sprout
          className="pointer-events-none absolute -bottom-10 -right-8 h-48 w-48 text-primary/10 sm:h-64 sm:w-64"
          strokeWidth={1}
          aria-hidden="true"
        />
      </section>

      {/* Retrieval errors */}

      {overview.errors.length > 0 && (
        <section
          aria-label="Overview data errors"
          className="space-y-3 rounded-2xl border border-danger/30 bg-surface p-4"
        >
          <div className="flex items-center gap-2 text-danger">
            <AlertCircle
              className="h-4 w-4"
              aria-hidden="true"
            />

            <h3 className="font-semibold">
              Some data could not be retrieved
            </h3>
          </div>

          {overview.errors.map(error => (
            <div
              key={error.label}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {error.label}
                </p>

                <p className="mt-1 break-words text-xs text-muted">
                  {error.message}
                </p>
              </div>

              <button
                type="button"
                className="button-secondary"
                onClick={error.retry}
              >
                Retry
              </button>
            </div>
          ))}
        </section>
      )}

      {/* Summary metrics */}

      <section
        aria-labelledby="growth-summary-heading"
        className="space-y-4"
      >
        <div>
          <h2
            id="growth-summary-heading"
            className="text-xl font-semibold"
          >
            Growth at a glance
          </h2>

          <p className="mt-1 text-sm text-muted">
            A snapshot of your personal and professional development.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <OverviewMetric
            label="Skills"
            value={skills?.active ?? null}
            description={
              skills
                ? `${skills.assessed} assessed · ${skills.unassessed} awaiting assessment`
                : "Your skill development catalog"
            }
            icon={<Brain className="h-5 w-5" />}
            onClick={() => onNavigate("skills")}
          />

          <OverviewMetric
            label="Learning completed"
            value={learning?.completed ?? null}
            description={
              learning
                ? `${learning.inProgress} currently in progress`
                : "Your learning journey"
            }
            icon={<BookOpen className="h-5 w-5" />}
            onClick={() => onNavigate("learning")}
          />

          <OverviewMetric
            label="Total practice"
            value={
              practice
                ? formatPracticeDuration(
                    practice.totalDurationMs,
                  )
                : null
            }
            description={
              practice
                ? `${practice.totalSessions} recorded sessions`
                : "Time invested in your development"
            }
            icon={<Clock className="h-5 w-5" />}
            onClick={() => onNavigate("practice")}
          />

          <OverviewMetric
            label="Active paths"
            value={paths?.activePaths ?? null}
            description={
              paths
                ? `${paths.completedSteps} development steps completed`
                : "Your structured development plans"
            }
            icon={<Route className="h-5 w-5" />}
            onClick={() => onNavigate("paths")}
          />
        </div>
      </section>

      {/* Skills and practice */}

      <div className="grid items-stretch gap-5 xl:grid-cols-2">
        <OverviewPanel
          title="Skill development"
          description="Understand your current proficiency and assessment coverage."
          icon={<Brain className="h-5 w-5" />}
          actionLabel="View skills and assessments"
          onNavigate={() => onNavigate("skills")}
        >
          {skills ? (
            skills.active > 0 ? (
              <>
                <SkillDistributionChart
                  distribution={skills.distribution}
                />

                <OverviewProgress
                  label="Assessment coverage"
                  value={skills.assessmentCoverage}
                  detail={
                    `${skills.assessed} of ${skills.active} skills assessed`
                  }
                />

                <OverviewProgress
                  label="Proficiency targets reached"
                  value={skills.targetAchievement}
                  detail={
                    skills.withTargets > 0
                      ? `${skills.targetsReached} of ${skills.withTargets} targets reached`
                      : "No proficiency targets set yet"
                  }
                />
              </>
            ) : (
              <OverviewEmpty>
                Add your first skill to begin tracking
                proficiency and development targets.
              </OverviewEmpty>
            )
          ) : (
            <OverviewUnavailable loading={busy} />
          )}
        </OverviewPanel>

        <OverviewPanel
          title="Practice activity"
          description="See how consistently you invest time in your growth."
          icon={<Clock className="h-5 w-5" />}
          actionLabel="View practice"
          onNavigate={() => onNavigate("practice")}
        >
          {practice ? (
            <>
              <PracticeActivityChart
                activity={practice.activity}
              />

              <OverviewSmallMetrics
                items={[
                  {
                    label: "This week",
                    value: formatPracticeDuration(
                      practice.weeklyDurationMs,
                    ),
                  },
                  {
                    label: "Sessions this week",
                    value: practice.weeklySessions,
                  },
                  {
                    label: "Average session",
                    value: formatPracticeDuration(
                      practice.averageDurationMs,
                    ),
                  },
                  {
                    label: "All-time sessions",
                    value: practice.totalSessions,
                  },
                ]}
              />
            </>
          ) : (
            <OverviewUnavailable loading={busy} />
          )}
        </OverviewPanel>
      </div>

      {/* Learning and paths */}

      <div className="grid items-stretch gap-5 xl:grid-cols-2">
        <OverviewPanel
          title="Learning progress"
          description="Keep track of what you are learning and what you have accomplished."
          icon={<BookOpen className="h-5 w-5" />}
          actionLabel="View learning"
          onNavigate={() => onNavigate("learning")}
        >
          {learning ? (
            <>
              <OverviewProgress
                label="Learning completion"
                value={calculateOverviewPercentage(
                  learning.completed,
                  learning.active,
                )}
                detail={
                  `${learning.completed} of ${learning.active} non-archived learning items completed`
                }
              />

              <OverviewSmallMetrics
                items={[
                  { label: "Planned", value: learning.planned },
                  { label: "In progress", value: learning.inProgress },
                  { label: "Completed", value: learning.completed },
                  { label: "Paused", value: learning.paused },
                  { label: "Abandoned", value: learning.abandoned },
                  { label: "Favorites", value: learning.favorites },
                ]}
              />

              {learning.active === 0 && (
                <OverviewEmpty>
                  Add a course, book, tutorial or another
                  learning objective to get started.
                </OverviewEmpty>
              )}
            </>
          ) : (
            <OverviewUnavailable loading={busy} />
          )}
        </OverviewPanel>

        <OverviewPanel
          title="Development paths"
          description="Follow your structured plans and celebrate meaningful milestones."
          icon={<Route className="h-5 w-5" />}
          actionLabel="View development paths"
          onNavigate={() => onNavigate("paths")}
        >
          {paths ? (
            <>
              <OverviewProgress
                label="Overall step completion"
                value={calculateOverviewPercentage(
                  paths.completedSteps,
                  paths.totalSteps,
                )}
                detail={
                  `${paths.completedSteps} of ${paths.totalSteps} development steps completed`
                }
              />

              <OverviewSmallMetrics
                items={[
                  { label: "Active paths", value: paths.activePaths },
                  { label: "Completed paths", value: paths.completedPaths },
                  { label: "Total steps", value: paths.totalSteps },
                  {
                    label: "Remaining steps",
                    value: paths.totalSteps - paths.completedSteps,
                  },
                ]}
              />

              {paths.totalSteps === 0 && (
                <OverviewEmpty>
                  Create a development path and break
                  your aspirations into achievable steps.
                </OverviewEmpty>
              )}
            </>
          ) : (
            <OverviewUnavailable loading={busy} />
          )}
        </OverviewPanel>
      </div>

      {/* Priorities and investment */}

      <div className="grid items-stretch gap-5 xl:grid-cols-2">
        <OverviewPanel
          title="Development priorities"
          description="Skills awaiting assessment or below your proficiency targets."
          icon={<Target className="h-5 w-5" />}
          actionLabel="Explore your skills"
          onNavigate={() => onNavigate("skills")}
        >
          {skills ? (
            skills.prioritySkills.length > 0 ? (
              <div className="space-y-3">
                {skills.prioritySkills.map(skill => (
                  <article
                    key={skill.id}
                    className="space-y-2 rounded-xl border border-border p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h4 className="min-w-0 break-words text-sm font-semibold">
                        {skill.title}
                      </h4>

                      {skill.favorite && (
                        <Star
                          className="h-4 w-4 shrink-0 fill-primary text-primary"
                          aria-label="Favorite"
                        />
                      )}
                    </div>

                    <p className="text-xs text-muted">
                      {getSkillProficiencyLabel(
                        skill.currentProficiency,
                      )}

                      {skill.targetProficiency !== undefined &&
                        ` · Target level ${skill.targetProficiency}`}
                    </p>

                    <p className="text-xs font-medium text-primary">
                      {skill.currentProficiency === 0
                        ? "Ready for an assessment"
                        : "Continue developing this skill"}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <OverviewEmpty>
                {skills.active === 0
                  ? "Add skills to discover your development priorities."
                  : "No unassessed skills or outstanding proficiency targets."}
              </OverviewEmpty>
            )
          ) : (
            <OverviewUnavailable loading={busy} />
          )}
        </OverviewPanel>

        <OverviewPanel
          title="Most-practiced skills"
          description="Discover which skills receive the most of your recorded practice time."
          icon={<Clock className="h-5 w-5" />}
          actionLabel="Explore practice sessions"
          onNavigate={() => onNavigate("practice")}
        >
          {practicedSkills ? (
            <PracticedSkillsChart skills={practicedSkills} />
          ) : (
            <OverviewUnavailable loading={busy} />
          )}
        </OverviewPanel>
      </div>

      {/* Personal and professional development */}

      <div className="grid items-stretch gap-5 xl:grid-cols-2">
        <OverviewPanel
          title="Personal development"
          description="Make space for your interests, curiosity and personal aspirations."
          icon={<Heart className="h-5 w-5" />}
          actionLabel="View personal development"
          onNavigate={() => onNavigate("personal")}
        >
          {personal ? (
            <>
              <OverviewSmallMetrics
                items={[
                  { label: "Interests", value: personal.interests },
                  {
                    label: "Development areas",
                    value: personal.developmentAreas,
                  },
                  { label: "Favorites", value: personal.favorites },
                  { label: "Archived", value: personal.archived },
                ]}
              />

              {personal.interests +
                personal.developmentAreas === 0 ? (
                <OverviewEmpty>
                  Explore something you are curious about,
                  or identify an area of personal growth.
                </OverviewEmpty>
              ) : (
                <p className="text-sm leading-relaxed text-muted">
                  Personal development is about more than
                  professional accomplishments. Make time for
                  the things that matter to you.
                </p>
              )}
            </>
          ) : (
            <OverviewUnavailable loading={busy} />
          )}
        </OverviewPanel>

        <OverviewPanel
          title="Career development"
          description="Explore professional aspirations and track your role requirements."
          icon={<Briefcase className="h-5 w-5" />}
          actionLabel="View career development"
          onNavigate={() => onNavigate("career")}
        >
          {career ? (
            <OverviewSmallMetrics
              items={[
                {
                  label: "Career directions",
                  value: career.directions,
                },
                {
                  label: "Target roles",
                  value: career.roles,
                },
                {
                  label: "Experiences",
                  value: career.experiences,
                },
                {
                  label: "Required skills",
                  value: career.requiredSkills,
                },
              ]}
            />
          ) : (
            <OverviewUnavailable loading={busy} />
          )}

          {readiness ? (
            readiness.length > 0 ? (
              <div className="space-y-4">
                <h4 className="text-sm font-semibold">
                  Role requirement satisfaction
                </h4>

                {readiness.slice(0, 3).map(role => (
                  <article
                    key={role.roleId}
                    className="space-y-3 rounded-xl border border-border p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h5 className="min-w-0 break-words text-sm font-semibold">
                        {role.title}
                      </h5>

                      {role.favorite && (
                        <Star
                          className="h-4 w-4 shrink-0 fill-primary text-primary"
                          aria-label="Favorite"
                        />
                      )}
                    </div>

                    <OverviewProgress
                      label="Requirements satisfied"
                      value={role.satisfaction}
                      detail={
                        role.totalRequirements > 0
                          ? `${role.satisfiedRequirements} of ${role.totalRequirements} requirements satisfied`
                          : "No skill requirements defined"
                      }
                    />

                    <OverviewProgress
                      label="Assessment coverage"
                      value={role.coverage}
                    />

                    {role.totalRequirements > 0 && (
                      <p className="text-xs leading-relaxed text-muted">
                        {role.belowRequirement} below target
                        {" · "}
                        {role.unassessed} unassessed
                        {" · "}
                        {role.unavailable} unavailable
                      </p>
                    )}
                  </article>
                ))}

                {readiness.length > 3 && (
                  <p className="text-xs text-muted">
                    Showing 3 of {readiness.length} roles.
                    View Career for the complete library.
                  </p>
                )}

                <p className="text-xs leading-relaxed text-muted">
                  These metrics reflect your recorded skill
                  requirements and assessments, not hiring
                  probability.
                </p>
              </div>
            ) : (
              <OverviewEmpty>
                Define a target role and its required skills
                to begin tracking career readiness.
              </OverviewEmpty>
            )
          ) : (
            career && (
              <OverviewUnavailable loading={busy} />
            )
          )}
        </OverviewPanel>
      </div>
    </div>
  );
}
