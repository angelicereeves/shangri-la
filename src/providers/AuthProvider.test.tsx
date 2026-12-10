// @vitest-environment jsdom

import { act, useContext } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";

import { AuthContext, AuthProvider } from "./AuthProvider";
import type { AuthContextValue } from "@/types/auth";

const mocks = vi.hoisted(() => ({
  auth: { currentUser: null as User | null },
  subscribe: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  initialize: vi.fn(),
  getProfile: vi.fn(),
  getPreferences: vi.fn(),
}));

vi.mock("firebase/auth", () => ({
  onAuthStateChanged: mocks.subscribe,
  updateProfile: vi.fn(),
}));
vi.mock("@/lib/firebase/client", () => ({ auth: mocks.auth }));
vi.mock("@/services/authService", () => ({
  registerAccount: vi.fn(),
  loginAccount: mocks.login,
  logoutAccount: mocks.logout,
  sendPasswordRecovery: vi.fn(),
  sendAccountVerification: vi.fn(),
  refreshAuthenticatedUser: vi.fn(),
}));
vi.mock("@/services/userService", () => ({
  getUserProfile: mocks.getProfile,
  initializeUser: mocks.initialize,
  recordUserLogin: vi.fn(),
}));
vi.mock("@/services/preferencesService", () => ({
  getUserPreferences: mocks.getPreferences,
  subscribeToUserPreferences: vi.fn(() => () => {}),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  mocks.auth.currentUser = null;
  vi.unstubAllGlobals();
});

async function mount() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let value: AuthContextValue | undefined;
  let observe!: (user: User | null) => void;
  const unsubscribe = vi.fn();
  mocks.subscribe.mockImplementation((_auth, listener: typeof observe) => {
    observe = listener;
    return unsubscribe;
  });
  mocks.getProfile.mockImplementation(async (uid: string) => ({ uid }));
  mocks.getPreferences.mockResolvedValue({});

  function Consumer() {
    value = useContext(AuthContext);
    return null;
  }

  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<AuthProvider><Consumer /></AuthProvider>));
  return {
    value: () => value!,
    change: async (user: User | null) => {
      mocks.auth.currentUser = user;
      await act(async () => observe(user));
    },
    unmount: async () => act(async () => root.unmount()),
    unsubscribe,
  };
}

it("reconciles cross-tab sign-in after a failed local login without signing out the new user", async () => {
  const view = await mount();
  try {
    const login = deferred<User>();
    mocks.login.mockReturnValue(login.promise);
    await view.change(null);
    let pending!: Promise<unknown>;
    await act(async () => {
      pending = view.value().login({ email: "a@example.test", password: "password" }).catch((error: unknown) => error);
    });

    await view.change({ uid: "account-b" } as User);
    await act(async () => {
      login.reject(new Error("Invalid credentials"));
      await pending;
    });

    expect(mocks.logout).not.toHaveBeenCalled();
    expect(view.value().user?.uid).toBe("account-b");
    expect(view.value().profile?.uid).toBe("account-b");
    expect(view.value().loading).toBe(false);
  } finally {
    await view.unmount();
  }
});

it("discards a delayed profile read after switching accounts and unsubscribes on unmount", async () => {
  const view = await mount();
  try {
    const delayed = deferred<{ uid: string }>();
    mocks.getProfile.mockReturnValueOnce(delayed.promise);
    await view.change({ uid: "account-a" } as User);
    await view.change({ uid: "account-b" } as User);

    await act(async () => delayed.resolve({ uid: "account-a" }));

    expect(view.value().user?.uid).toBe("account-b");
    expect(view.value().profile?.uid).toBe("account-b");
    expect(view.value().error).toBeNull();
  } finally {
    await view.unmount();
  }
  expect(view.unsubscribe).toHaveBeenCalledOnce();
});

it("recovers a signed-in session after initialization fails without invoking sign-out", async () => {
  const view = await mount();
  try {
    await view.change(null);
    const user = { uid: "account-a" } as User;
    mocks.login.mockImplementationOnce(async () => {
      mocks.auth.currentUser = user;
      return user;
    });
    mocks.initialize.mockRejectedValueOnce(new Error("Profile initialization interrupted"));
    await act(async () => {
      await expect(view.value().login({ email: "a@example.test", password: "password" }))
        .rejects.toThrow("Profile initialization interrupted");
    });

    expect(mocks.logout).not.toHaveBeenCalled();
    expect(view.value().user).toBe(user);
    expect(view.value().profile?.uid).toBe(user.uid);
    expect(view.value().loading).toBe(false);
  } finally {
    await view.unmount();
  }
});
