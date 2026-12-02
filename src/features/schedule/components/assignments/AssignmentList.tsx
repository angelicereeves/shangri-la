import type {
  ScheduleAssignmentInformation,
} from "@/features/schedule/hooks/useScheduleAssignments";

import type {
  DateKey,
} from "@/types/common";

import AssignmentCard, {
  type AssignmentAction,
} from "./AssignmentCard";

/* =========================================================
   Component props
========================================================= */

interface Props {
  items: readonly ScheduleAssignmentInformation[];

  today: DateKey;

  disabled?: boolean;

  onAction: (
    action: AssignmentAction,
    information: ScheduleAssignmentInformation
  ) => void;

  onEdit: (
    information: ScheduleAssignmentInformation
  ) => void;
}

/* =========================================================
   Assignment list
========================================================= */

export default function AssignmentList({
  items,
  today,
  disabled = false,
  onAction,
  onEdit,
}: Props) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => (
        <AssignmentCard
          key={item.assignment.id}
          information={item}
          today={today}
          disabled={disabled}
          onAction={onAction}
          onEdit={onEdit}
        />
      ))}
    </div>
  );
}