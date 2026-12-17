import { expect, it, vi } from "vitest";
import { getDocFromServer, getDocsFromServer } from "firebase/firestore";
import { RequestCancelledError } from "@/lib/utils/requestCancellation";
import { readGrowthCareer, readGrowthCareerRole } from "./careerReadService";

vi.mock("firebase/firestore", () => ({
  getDocFromServer: vi.fn(), getDocsFromServer: vi.fn(),
}));
vi.mock("@/lib/firebase/growthReferences", () => ({
  growthCollection: vi.fn(), growthDocument: vi.fn(),
}));

it("rejects unsafe ids and invalid filters before reading", async () => {
  await expect(readGrowthCareerRole("owner", "bad/id")).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  await expect(readGrowthCareer("owner", { status: "archived" as never }))
    .rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  expect(getDocFromServer).not.toHaveBeenCalled();
  expect(getDocsFromServer).not.toHaveBeenCalled();
});

it("distinguishes missing documents, wrong identities and cancellation", async () => {
  const get = vi.mocked(getDocFromServer);
  get.mockResolvedValueOnce({ exists: () => false } as never);
  await expect(readGrowthCareerRole("owner", "role-a")).resolves.toBeNull();
  get.mockResolvedValueOnce({ exists: () => true, id: "role-b" } as never);
  await expect(readGrowthCareerRole("owner", "role-a")).rejects.toMatchObject({ code: "INTEGRITY_ERROR" });
  const controller = new AbortController();
  get.mockResolvedValueOnce({ exists: () => false } as never);
  const pending = readGrowthCareerRole("owner", "role-a", { signal: controller.signal });
  controller.abort();
  await expect(pending).rejects.toBeInstanceOf(RequestCancelledError);
  await expect(readGrowthCareer("owner", { signal: controller.signal }))
    .rejects.toBeInstanceOf(RequestCancelledError);
  expect(getDocsFromServer).not.toHaveBeenCalled();
});
