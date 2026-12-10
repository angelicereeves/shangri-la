import type {
  DataExportErrorCode,
} from "@/types/dataExport";

export class DataExportError extends Error {
  readonly code: DataExportErrorCode;

  constructor(
    code: DataExportErrorCode,
    message: string
  ) {
    super(message);

    this.name = "DataExportError";
    this.code = code;
  }
}
