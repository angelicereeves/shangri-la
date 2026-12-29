import {
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

import {
  getFirebaseAdminAuth,
  getFirebaseAdminFirestore,
} from "@/lib/firebase/admin";

import {
  COLLECTIONS,
  DOCUMENTS,
} from "@/config/database";

import {
  assertRelationshipIntegrationEnvironment,
  createAccount,
  submitInvitation,
  requireInvitationId,
} from "./support/integrationAccounts";

beforeAll(() => {
  assertRelationshipIntegrationEnvironment();
});

describe("Growth collaboration atomicity fixture", () => {
  it("creates isolated owner and collaborator accounts", async () => {
    const owner = await createAccount();
    const collaborator = await createAccount();

    expect(owner.uid).not.toBe(collaborator.uid);
    expect(owner.email).not.toBe(collaborator.email);

    const auth = getFirebaseAdminAuth();
    const database = getFirebaseAdminFirestore();

    for (const account of [owner, collaborator]) {
      const authAccount = await auth.getUser(account.uid);

      expect(authAccount.email).toBe(account.email);
      expect(authAccount.emailVerified).toBe(true);
      expect(authAccount.disabled).toBe(false);

      const reference = database
        .collection(COLLECTIONS.USERS)
        .doc(account.uid);

      const snapshot = await reference.get();

      expect(snapshot.exists).toBe(true);
      expect(snapshot.data()).toMatchObject({
        uid: account.uid,
        email: account.email,
      });

      const preferences = await reference
        .collection(COLLECTIONS.PREFERENCES)
        .doc(DOCUMENTS.GENERAL_PREFERENCES)
        .get();

      expect(preferences.data()).toMatchObject({
        privacy: {
          allowConnectionRequests: true,
        },
      });
    }
  });

  it("creates an authoritative invitation between fixture accounts", async () => {
    const owner = await createAccount();
    const collaborator = await createAccount();

    const invitation = await submitInvitation(
      owner,
      collaborator,
    );

    expect(invitation.submitted).toBe(true);

    const invitationId = requireInvitationId(
      invitation.invitationId,
    );

    expect(invitationId).toEqual(expect.any(String));
    expect(invitationId.length).toBeGreaterThan(0);
  });
});
