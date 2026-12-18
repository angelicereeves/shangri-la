import {
  Archive,
  GraduationCap,
  Layers,
  Tag,
} from "lucide-react";

import {
  getGrowthAssociationDisplayLabel,
  limitGrowthAssociationLabels,
  resolveGrowthAssociations,
  type GrowthAssociationIndex,
  type GrowthAssociationLabel,
  type GrowthAssociationReferences,
} from "../../shared/associationPresentation";

interface GrowthAssociationSummaryProps {
  references: GrowthAssociationReferences;
  index: GrowthAssociationIndex;
  compact?: boolean;
  heading?: string;
}

function AssociationBadge({
  association,
}: {
  association: GrowthAssociationLabel;
}) {
  const archived = association.status === "archived";

  const uncertain =
    association.status === "unavailable" ||
    association.status === "unverified";

  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs ${
        uncertain
          ? "border border-warning/30 bg-warning/5 text-warning"
          : archived
            ? "bg-surface-secondary text-muted"
            : "bg-surface-secondary text-foreground"
      }`}
    >
      {archived && (
        <Archive
          aria-hidden="true"
          className="h-3 w-3 shrink-0"
        />
      )}

      {association.color && (
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{
            backgroundColor: association.color,
          }}
        />
      )}

      <span className="min-w-0 break-words">
        {getGrowthAssociationDisplayLabel(association)}
      </span>
    </span>
  );
}

function AssociationGroup({
  label,
  associations,
  compact,
  icon: Icon,
}: {
  label: string;
  associations: readonly GrowthAssociationLabel[];
  compact: boolean;
  icon: typeof Tag;
}) {
  const { visible, remaining } =
    limitGrowthAssociationLabels(
      associations,
      compact,
    );

  if (compact && associations.length === 0) {
    return null;
  }

  return (
    <div className="min-w-0 space-y-2">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
        <Icon
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0"
        />

        {label}

        {associations.length > 0 && (
          <span>({associations.length})</span>
        )}
      </p>

      {visible.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {visible.map((association) => (
            <AssociationBadge
              key={association.key}
              association={association}
            />
          ))}

          {remaining > 0 && (
            <span className="rounded-lg bg-surface-secondary px-2.5 py-1 text-xs text-muted">
              +{remaining} more
            </span>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted">
          None assigned
        </p>
      )}
    </div>
  );
}

export default function GrowthAssociationSummary({
  references,
  index,
  compact = false,
  heading = "Learning associations",
}: GrowthAssociationSummaryProps) {
  const summary = resolveGrowthAssociations(
    references,
    index,
  );

  const hasAssociations =
    summary.organization !== null ||
    summary.skills.length > 0 ||
    summary.tags.length > 0;

  const organizationUnverified =
    !summary.organizationCurrent &&
    (
      summary.organization !== null ||
      summary.tags.length > 0
    );

  const skillsUnverified =
    !summary.skillsCurrent &&
    summary.skills.length > 0;

  if (compact && !hasAssociations) {
    return null;
  }

  return (
    <div
      className={
        compact
          ? "min-w-0 space-y-3"
          : "min-w-0 space-y-4 rounded-2xl border border-border p-4 sm:p-5"
      }
    >
      {!compact && (
        <div>
          <h4 className="font-semibold">
            {heading}
          </h4>

          <p className="mt-1 text-xs text-muted">
            How this item connects to your growth.
          </p>
        </div>
      )}

      {(summary.organization || !compact) && (
        <div className="min-w-0 space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-medium text-muted">
            <Layers
              aria-hidden="true"
              className="h-3.5 w-3.5 shrink-0"
            />

            Organization
          </p>

          {summary.organization ? (
            <AssociationBadge
              association={summary.organization}
            />
          ) : (
            <p className="text-xs text-muted">
              No organization assigned
            </p>
          )}
        </div>
      )}

      <AssociationGroup
        label="Related skills"
        associations={summary.skills}
        compact={compact}
        icon={GraduationCap}
      />

      <AssociationGroup
        label="Tags"
        associations={summary.tags}
        compact={compact}
        icon={Tag}
      />

      {(organizationUnverified || skillsUnverified) && (
        <p className="text-xs text-warning">
          Association information is not fully verified.
          Previously loaded names may be outdated.
        </p>
      )}
    </div>
  );
}
