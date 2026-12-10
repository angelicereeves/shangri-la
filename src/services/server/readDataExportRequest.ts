import { DataExportError } from "@/features/dataManagement/utils/dataExportError";

const maxRequestBytes = 4096;

export async function readDataExportRequest(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) {
    throw new DataExportError("INVALID_REQUEST", "The export request must contain valid JSON.");
  }

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";

  function cancelRead() {
    void reader?.cancel().catch(() => {});
  }

  request.signal.addEventListener("abort", cancelRead, { once: true });
  try {
    while (true) {
      request.signal.throwIfAborted();
      const chunk = await reader.read();
      if (chunk.done) break;

      bytes += chunk.value.byteLength;
      if (bytes > maxRequestBytes) {
        throw new DataExportError("INVALID_REQUEST", "The export request is too large.");
      }
      body += decoder.decode(chunk.value, { stream: true });
    }

    request.signal.throwIfAborted();
    return JSON.parse(body + decoder.decode());
  } catch (error) {
    cancelRead();
    if (error instanceof DataExportError || request.signal.aborted) throw error;
    throw new DataExportError("INVALID_REQUEST", "The export request must contain valid JSON.");
  } finally {
    request.signal.removeEventListener("abort", cancelRead);
    reader.releaseLock();
  }
}
