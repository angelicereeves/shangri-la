import type {
  DataExportCategoryId,
} from "@/config/dataExport";

import type {
  DataExportRequest,
} from "@/lib/validation/dataExport";

/* =========================================================
   JSON-Compatible Values
========================================================= */

export type ExportJsonValue =
  | null
  | boolean
  | number
  | string
  | ExportJsonValue[]
  | { [key: string]: ExportJsonValue };

export type ExportJsonObject = {
  [key: string]: ExportJsonValue;
};

/* =========================================================
   Export Records
========================================================= */

export interface ExportedTimestamp {
  seconds: number;
  nanoseconds: number;
  iso: string;
}

export interface ExportedDocument {
  id: string;
  path: string;
  createdAt: ExportedTimestamp | null;
  updatedAt: ExportedTimestamp | null;
  data: ExportJsonObject;
}

export interface ExportedCollection {
  name: string;
  documentCount: number;
  documents: ExportedDocument[];
}

export interface ExportedCategory {
  id: DataExportCategoryId;
  documentCount: number;
  profile: ExportedDocument | null;
  collections: ExportedCollection[];
}

/* =========================================================
   Export Manifest
========================================================= */

export interface DataExportManifest {
  schemaVersion: number;
  application: "Shangri-La";
  exportedAt: string;
  userId: string;
  scope: DataExportRequest["scope"];
  consistency: "best-effort";
  categories: DataExportCategoryId[];
  documentCount: number;
}

export interface UserDataExport {
  manifest: DataExportManifest;
  data: ExportedCategory[];
}

/* =========================================================
   Export Errors
========================================================= */

export type DataExportErrorCode =
  | "UNAUTHENTICATED"
  | "INVALID_REQUEST"
  | "PROFILE_NOT_FOUND"
  | "EXPORT_LIMIT_EXCEEDED"
  | "UNSUPPORTED_DATA"
  | "EXPORT_FAILED";
