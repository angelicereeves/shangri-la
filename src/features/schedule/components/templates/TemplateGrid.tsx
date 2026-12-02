"use client";

import type {
  EntityId,
} from "@/types/common";

import type {
  ScheduleTemplateInformation,
} from "@/features/schedule/hooks/useScheduleTemplates";

import TemplateCard from "./TemplateCard";

/* =========================================================
   Component types
========================================================= */

interface TemplateGridProps {
  templates: ScheduleTemplateInformation[];

  usageReady: boolean;

  onEdit: (templateId: EntityId) => void;

  onDuplicate: (templateId: EntityId) => void;

  onArchive: (templateId: EntityId) => void;

  onRestore: (templateId: EntityId) => void;
}

/* =========================================================
   Responsive template grid
========================================================= */

export default function TemplateGrid({
  templates,
  usageReady,
  onEdit,
  onDuplicate,
  onArchive,
  onRestore,
}: TemplateGridProps) {
  if (templates.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Schedule templates"
      className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3"
    >
      {templates.map((information) => (
        <TemplateCard
          key={information.template.id}
          information={information}
          usageReady={usageReady}
          onEdit={onEdit}
          onDuplicate={onDuplicate}
          onArchive={onArchive}
          onRestore={onRestore}
        />
      ))}
    </section>
  );
}