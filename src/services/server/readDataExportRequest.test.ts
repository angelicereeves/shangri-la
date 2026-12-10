import { describe, expect, it, vi } from "vitest";
import { readDataExportRequest } from "./readDataExportRequest";

function requestWithStream(stream: ReadableStream<Uint8Array>, signal?: AbortSignal) {
  return new Request("http://localhost/api/account/data/export", {
    method: "POST",
    body: stream,
    duplex: "half",
    signal,
  } as RequestInit & { duplex: "half" });
}

describe("data export request body", () => {
  it("preserves UTF-8 characters split across chunks", async () => {
    const bytes = new TextEncoder().encode('{"value":"\u{1F33F}"}');
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    });

    await expect(readDataExportRequest(requestWithStream(stream))).resolves.toEqual({ value: "\u{1F33F}" });
  });

  it("rejects oversized requests and cancels the unread stream", async () => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(4096));
        controller.enqueue(new Uint8Array(1));
      },
      cancel,
    });

    await expect(readDataExportRequest(requestWithStream(stream))).rejects.toThrow("too large");
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("rejects malformed UTF-8 and malformed JSON", async () => {
    for (const body of [Uint8Array.of(0xff), "{"]) {
      const request = new Request("http://localhost", { method: "POST", body });
      await expect(readDataExportRequest(request)).rejects.toThrow("valid JSON");
    }
  });

  it("cancels a pending read when the request aborts", async () => {
    const abort = new AbortController();
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({ cancel });
    const result = readDataExportRequest(requestWithStream(stream, abort.signal));

    abort.abort();
    await expect(result).rejects.toMatchObject({ name: "AbortError" });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("does not consume an already cancelled request", async () => {
    const abort = new AbortController();
    abort.abort();
    const stream = new ReadableStream<Uint8Array>();
    await expect(readDataExportRequest(requestWithStream(stream, abort.signal))).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});
