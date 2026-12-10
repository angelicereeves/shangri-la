"use client";

import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  Database,
  Download,
  FileJson,
  ShieldCheck,
  LoaderCircle,
  Trash2,
  X,
} from "lucide-react";

import { useAuth } from "@/hooks/useAuth";

import {
  DATA_EXPORT_CATEGORIES,
  DATA_EXPORT_CATEGORY_IDS,
  DATA_EXPORT_LIMITS,
  type DataExportCategoryId,
} from "@/config/dataExport";

import {
  exportAndDownloadUserData,
  DataExportApiError,
} from "@/services/dataExportApiService";

import type {
  DataExportRequest,
} from "@/lib/validation/dataExport";

import SettingsPageLayout from
  "@/features/settings/components/SettingsPageLayout";

import SettingsCard from
  "@/features/settings/components/SettingsCard";

import SettingsToggle from
  "@/features/settings/components/SettingsToggle";

import SettingsFeedback from
  "@/features/settings/components/SettingsFeedback";

function DataManagementEditor({
  uid,
}: {
  uid: string;
}) {
  const [scope, setScope] =
    useState<"all" | "selected">("all");

  const [selected, setSelected] = useState<
    DataExportCategoryId[]
  >([...DATA_EXPORT_CATEGORY_IDS]);

  const [exporting, setExporting] =
    useState(false);

  const [error, setError] =
    useState<string | null>(null);

  const [success, setSuccess] =
    useState<string | null>(null);

  const activeRequest =
    useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      activeRequest.current?.abort();
      activeRequest.current = null;
    };
  }, []);

  function clearFeedback() {
    setError(null);
    setSuccess(null);
  }

  function updateCategory(
    category: DataExportCategoryId,
    checked: boolean
  ) {
    clearFeedback();

    setSelected((previous) =>
      DATA_EXPORT_CATEGORY_IDS.filter(
        (id) =>
          id === category
            ? checked
            : previous.includes(id)
      )
    );
  }

  async function handleExport() {
    if (activeRequest.current) return;

    clearFeedback();

    if (
      scope === "selected" &&
      selected.length === 0
    ) {
      setError(
        "Select at least one category to export."
      );

      return;
    }

    const request: DataExportRequest =
      scope === "all"
        ? { scope: "all" }
        : {
            scope: "selected",
            categories: [...selected],
          };

    const controller = new AbortController();

    activeRequest.current = controller;

    setExporting(true);

    try {
      await exportAndDownloadUserData(
        uid,
        request,
        {
          signal: controller.signal,
        }
      );

      if (
        activeRequest.current === controller &&
        !controller.signal.aborted
      ) {
        setSuccess(
          "Your export has been prepared and the download has started."
        );
      }
    } catch (cause) {
      if (
        activeRequest.current !== controller ||
        controller.signal.aborted
      ) {
        return;
      }

      if (cause instanceof DataExportApiError) {
        setError(cause.message);
      } else {
        setError(
          "Your export could not be completed. Please try again."
        );
      }
    } finally {
      if (
        activeRequest.current === controller
      ) {
        activeRequest.current = null;
        setExporting(false);
      }
    }
  }

  function cancelExport() {
    activeRequest.current?.abort();

    activeRequest.current = null;

    setExporting(false);

    setError(null);

    setSuccess(
      "Your download request was canceled."
    );
  }

  const categoryCount =
    scope === "all"
      ? DATA_EXPORT_CATEGORY_IDS.length
      : selected.length;

  return (
    <>
      <section className="theme-gradient rounded-[2rem] p-7 text-white sm:p-9">
        <Database
          size={32}
          aria-hidden="true"
        />

        <h2 className="mt-5 text-3xl text-white sm:text-4xl">
          Your journey belongs to you.
        </h2>

        <p className="mt-4 max-w-xl text-sm leading-7 text-white/80">
          Download a copy of your supported
          personal records and keep your own
          archive of your journey through
          Shangri-La.
        </p>

        <div className="mt-7 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
            <p className="text-3xl font-semibold">
              {DATA_EXPORT_CATEGORY_IDS.length}
            </p>

            <p className="mt-2 text-sm text-white/75">
              Supported export categories
            </p>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/10 p-5">
            <p className="text-3xl font-semibold">
              JSON
            </p>

            <p className="mt-2 text-sm text-white/75">
              Structured export format
            </p>
          </div>
        </div>
      </section>

      <SettingsFeedback
        error={error}
        success={success}
      />

      <SettingsCard
        title="Export your personal data"
        description="Choose which supported records to include in your downloadable archive."
        icon={Download}
      >
        <fieldset
          disabled={exporting}
          className="space-y-3"
        >
          <legend className="mb-3 text-sm font-semibold">
            Export scope
          </legend>

          {[
            {
              id: "all",
              title: "All supported data",
              description:
                "Include every currently supported export category.",
            },
            {
              id: "selected",
              title: "Selected categories",
              description:
                "Choose the types of personal records to include.",
            },
          ].map((option) => (
            <label
              key={option.id}
              className="flex cursor-pointer items-start gap-4 rounded-2xl bg-surface-secondary p-5"
            >
              <input
                type="radio"
                name="export-scope"
                value={option.id}
                checked={scope === option.id}
                className="mt-1 accent-primary"
                onChange={() => {
                  clearFeedback();

                  setScope(
                    option.id === "all"
                      ? "all"
                      : "selected"
                  );
                }}
              />

              <span>
                <span className="block font-semibold">
                  {option.title}
                </span>

                <span className="mt-2 block text-sm leading-6 text-muted">
                  {option.description}
                </span>
              </span>
            </label>
          ))}
        </fieldset>

        {scope === "selected" && (
          <div className="mt-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="font-semibold">
                {selected.length} categories selected
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="button-ghost"
                  disabled={exporting}
                  onClick={() => {
                    clearFeedback();

                    setSelected([
                      ...DATA_EXPORT_CATEGORY_IDS,
                    ]);
                  }}
                >
                  Select all
                </button>

                <button
                  type="button"
                  className="button-ghost"
                  disabled={exporting}
                  onClick={() => {
                    clearFeedback();
                    setSelected([]);
                  }}
                >
                  Deselect all
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {DATA_EXPORT_CATEGORY_IDS.map(
                (category) => {
                  const definition =
                    DATA_EXPORT_CATEGORIES[category];

                  return (
                    <SettingsToggle
                      key={category}
                      label={definition.name}
                      description={
                        definition.description
                      }
                      checked={
                        selected.includes(category)
                      }
                      disabled={exporting}
                      onChange={(checked) => {
                        updateCategory(
                          category,
                          checked
                        );
                      }}
                    />
                  );
                }
              )}
            </div>
          </div>
        )}

        <div className="mt-6 rounded-2xl bg-surface-secondary p-5">
          <div className="flex items-center gap-3">
            <FileJson
              size={22}
              className="text-primary"
              aria-hidden="true"
            />

            <p className="font-semibold">
              Export summary
            </p>
          </div>

          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted">
                Categories
              </dt>

              <dd>{categoryCount}</dd>
            </div>

            <div className="flex justify-between gap-4">
              <dt className="text-muted">
                File format
              </dt>

              <dd>JSON</dd>
            </div>

            <div className="flex justify-between gap-4">
              <dt className="text-muted">
                Maximum export size
              </dt>

              <dd>
                {DATA_EXPORT_LIMITS.MAX_BYTES /
                  (1024 * 1024)} MiB
              </dd>
            </div>

            <div className="flex justify-between gap-4">
              <dt className="text-muted">
                Maximum records
              </dt>

              <dd>
                {DATA_EXPORT_LIMITS.MAX_DOCUMENTS.toLocaleString()}
              </dd>
            </div>
          </dl>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            className="button-primary"
            disabled={
              exporting ||
              categoryCount === 0
            }
            onClick={() => {
              void handleExport();
            }}
          >
            {exporting ? (
              <LoaderCircle
                size={18}
                className="animate-spin"
                aria-hidden="true"
              />
            ) : (
              <Download
                size={18}
                aria-hidden="true"
              />
            )}

            {exporting
              ? "Preparing export..."
              : "Download my data"}
          </button>

          {exporting && (
            <button
              type="button"
              className="button-secondary"
              onClick={cancelExport}
            >
              <X size={17} aria-hidden="true" />
              Cancel download
            </button>
          )}
        </div>

        {exporting && (
          <p
            role="status"
            className="mt-4 text-sm text-muted"
          >
            Preparing your personal records.
            Larger exports may take longer.
          </p>
        )}
      </SettingsCard>

      <SettingsCard
        title="Export availability"
        icon={FileJson}
      >
        <div className="space-y-3">
          {DATA_EXPORT_CATEGORY_IDS.map(
            (category) => {
              const definition =
                DATA_EXPORT_CATEGORIES[category];

              return (
                <div
                  key={category}
                  className="rounded-2xl bg-surface-secondary p-4"
                >
                  <p className="font-semibold">
                    {definition.name}
                  </p>

                  <p className="mt-2 text-sm leading-6 text-muted">
                    {definition.description}
                  </p>
                </div>
              );
            }
          )}
        </div>

        <p className="mt-5 text-sm leading-6 text-muted">
          Additional modules will be included
          as their export integrations become
          available. Exports reflect records
          retrieved during preparation and are
          not guaranteed to represent a single
          point-in-time database snapshot.
        </p>

        <p className="mt-3 text-sm leading-6 text-muted">
          JSON exports are personal archives.
          Importing or restoring an account
          from an export is not currently supported.
        </p>
      </SettingsCard>

      <SettingsCard
        title="Protect your downloaded data"
        icon={ShieldCheck}
      >
        <p className="text-sm leading-7 text-muted">
          Your export may contain private journal
          entries, personal routines, account
          information and other sensitive records.
          Store it somewhere secure and avoid
          sharing it with people you do not trust.
          Downloaded files are not password-protected
          by Shangri-La.
        </p>
      </SettingsCard>

      <SettingsCard
        title="Account deletion"
        icon={Trash2}
      >
        <div className="rounded-2xl bg-surface-secondary p-5">
          <p className="font-semibold">
            Not yet available
          </p>

          <p className="mt-3 text-sm leading-6 text-muted">
            Permanent account deletion will become
            available after the complete personal
            data removal and verification workflow
            has been implemented.
          </p>

          <p className="mt-3 text-sm leading-6 text-muted">
            Downloading your data does not delete
            or modify your account.
          </p>
        </div>
      </SettingsCard>
    </>
  );
}

export default function DataManagementPage() {
  const { user } = useAuth();

  return (
    <SettingsPageLayout section="data">
      {user ? (
        <DataManagementEditor
          key={user.uid}
          uid={user.uid}
        />
      ) : (
        <SettingsCard title="Account unavailable">
          <p className="text-sm text-muted">
            Sign in to manage your personal data.
          </p>
        </SettingsCard>
      )}
    </SettingsPageLayout>
  );
}
