// Regression tests for: next@16.4.3 upgrade
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getSession, headers, redirect } = vi.hoisted(() => ({
  getSession: vi.fn(),
  headers: vi.fn().mockResolvedValue(new Headers()),
  redirect: vi.fn((path: string): never => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("next/headers", () => ({ headers }));
vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession } } }));

import HomePage from "./page";

describe("home page authentication routing", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirects unauthenticated visitors to sign in", async () => {
    getSession.mockResolvedValue(null);

    await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT:/sign-in");
    expect(redirect).toHaveBeenCalledWith("/sign-in");
  });

  it("redirects authenticated visitors to their workspace", async () => {
    getSession.mockResolvedValue({ user: { id: "user-1" } });

    await expect(HomePage()).rejects.toThrow("NEXT_REDIRECT:/workspace");
    expect(redirect).toHaveBeenCalledWith("/workspace");
  });
});
