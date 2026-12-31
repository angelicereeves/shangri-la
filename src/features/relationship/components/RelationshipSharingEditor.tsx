"use client";

import {
  LockKeyhole,
  Eye,
  Pencil,
  ShieldCheck,
} from "lucide-react";

import type {
  ResourceDefinition,
  ResourceSharingMode,
} from "@/types/relationship/resources";

export interface SharingConfiguration {
  mode: ResourceSharingMode | null;
  capabilities: string[];
}

/** New shares default to the least-privileged useful access level. */
export function defaultSharingConfiguration(
  connected: boolean,
): SharingConfiguration {
  return {
    mode: connected ? "shared" : "associated",
    capabilities: [],
  };
}

const modeDetails = {
  associated: {
    label: "Private association",
    description:
      "Link this resource to your relationship without giving another account access.",
    icon: LockKeyhole,
  },
  shared: {
    label: "Shared",
    description:
      "Allow your connected account to view this resource without editing it.",
    icon: Eye,
  },
  collaborative: {
    label: "Collaborative",
    description:
      "Allow your connected account to view and perform explicitly permitted actions.",
    icon: Pencil,
  },
} as const;

export function isSharingConfigurationValid(
  configuration: SharingConfiguration,
  definition: ResourceDefinition,
  connected: boolean,
  scope?: "associated" | "connected",
): boolean {
  const { mode, capabilities } = configuration;

  if (!mode || !definition.supportedModes.includes(mode)) {
    return false;
  }

  if (mode !== "associated" && !connected) {
    return false;
  }

  if (scope === "associated" && mode !== "associated") {
    return false;
  }

  if (scope === "connected" && mode === "associated") {
    return false;
  }

  if (mode !== "collaborative") {
    return capabilities.length === 0;
  }

  return (
    capabilities.length > 0 &&
    new Set(capabilities).size === capabilities.length &&
    capabilities.every((id) =>
      definition.collaborativeCapabilities.some(
        (capability) => capability.id === id,
      ),
    )
  );
}

interface Props {
  definition: ResourceDefinition;
  configuration: SharingConfiguration;
  connected: boolean;
  scope?: "associated" | "connected";
  disabled?: boolean;
  onChange: (configuration: SharingConfiguration) => void;
}

export default function RelationshipSharingEditor({
  definition,
  configuration,
  connected,
  scope,
  disabled = false,
  onChange,
}: Props) {
  const modes = definition.supportedModes.filter((mode) => {
    if (scope === "associated") return mode === "associated";
    if (scope === "connected") return mode !== "associated";
    return true;
  });

  function selectMode(mode: ResourceSharingMode) {
    if (disabled || (mode !== "associated" && !connected)) {
      return;
    }

    if (mode === configuration.mode) return;

    onChange({
      mode,
      capabilities: [],
    });
  }

  function toggleCapability(id: string) {
    if (disabled || configuration.mode !== "collaborative") {
      return;
    }

    if (
      !definition.collaborativeCapabilities.some(
        (capability) => capability.id === id,
      )
    ) {
      return;
    }

    const selected = configuration.capabilities.includes(id);

    onChange({
      mode: "collaborative",
      capabilities: selected
        ? configuration.capabilities.filter((value) => value !== id)
        : [...configuration.capabilities, id].sort(),
    });
  }

  return (
    <fieldset disabled={disabled} className="space-y-5">
      <legend className="field-label mb-3">
        Access level
      </legend>

      <div className="grid gap-3 lg:grid-cols-3">
        {modes.map((mode) => {
          const details = modeDetails[mode];
          const Icon = details.icon;
          const selected = configuration.mode === mode;
          const unavailable = mode !== "associated" && !connected;

          return (
            <button
              key={mode}
              type="button"
              disabled={disabled || unavailable}
              aria-pressed={selected}
              onClick={() => selectMode(mode)}
              className={[
                "rounded-2xl border p-4 text-left transition-colors",
                selected
                  ? "border-primary bg-primary-soft"
                  : "border-border bg-surface",
                unavailable
                  ? "cursor-not-allowed opacity-50"
                  : "hover:border-primary",
              ].join(" ")}
            >
              <Icon size={22} aria-hidden="true" />

              <span className="mt-3 block font-semibold">
                {details.label}
              </span>

              <span className="muted-text mt-2 block text-sm">
                {details.description}
              </span>

              {unavailable && (
                <span className="mt-3 block text-xs font-medium">
                  Requires an active account connection
                </span>
              )}
            </button>
          );
        })}
      </div>

      {configuration.mode === "collaborative" && (
        <div className="space-y-3 rounded-2xl border border-border p-4">
          <div className="flex items-center gap-2">
            <ShieldCheck size={20} aria-hidden="true" />

            <h3 className="font-semibold">
              Collaboration permissions
            </h3>
          </div>

          <p className="muted-text text-sm">
            Select only the actions you want this person to perform.
            No editing permissions are selected automatically.
          </p>

          {definition.collaborativeCapabilities.map((capability) => (
            <label
              key={capability.id}
              className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-surface p-4"
            >
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-primary"
                checked={configuration.capabilities.includes(
                  capability.id,
                )}
                onChange={() => toggleCapability(capability.id)}
              />

              <span className="min-w-0">
                <span className="block font-medium">
                  {capability.label}
                </span>

                <span className="muted-text mt-1 block text-sm">
                  {capability.description}
                </span>
              </span>
            </label>
          ))}

          <p className="muted-text text-sm">
            {configuration.capabilities.length} permissions selected
          </p>
        </div>
      )}

      <div className="rounded-xl bg-surface-secondary p-4 text-sm">
        <p className="font-medium">You remain the owner.</p>

        <p className="muted-text mt-1">
          Sharing does not transfer ownership or allow another person
          to manage your sharing permissions.
        </p>
      </div>
    </fieldset>
  );
}
