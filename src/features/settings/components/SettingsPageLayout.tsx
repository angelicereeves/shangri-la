import type { ReactNode } from "react";

import Link from "next/link";

import { ArrowLeft } from "lucide-react";

import PageHeader from "@/components/layout/PageHeader";

import { ROUTES } from "@/config/routes";

import {
  getSettingsSection,
  type SettingsSectionId,
} from "@/config/settings";

interface SettingsPageLayoutProps {
  section: SettingsSectionId;
  title?: string;
  description?: string;
  children: ReactNode;
}

export default function SettingsPageLayout({
  section,
  title,
  description,
  children,
}: SettingsPageLayoutProps) {
  const definition =
    getSettingsSection(section);

  return (
    <div className="dashboard-container py-6 sm:py-10">
      <PageHeader
        title={title ?? definition.title}
        eyebrow="Your settings"
        description={
          description ?? definition.description
        }
        icon={definition.icon}
        actions={
          <Link
            href={ROUTES.SETTINGS.ROOT}
            className="button-secondary"
          >
            <ArrowLeft
              size={17}
              aria-hidden="true"
            />
            Back to Settings
          </Link>
        }
      />

      <div className="space-y-6">
        {children}
      </div>
    </div>
  );
}
