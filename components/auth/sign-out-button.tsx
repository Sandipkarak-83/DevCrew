"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [isPending, setIsPending] = useState(false);

  async function handleSignOut() {
    setError("");
    setIsPending(true);

    try {
      const result = await authClient.signOut();
      if (result.error) {
        setError(result.error.message || "Sign out failed. Please try again.");
        return;
      }

      router.replace("/sign-in");
      router.refresh();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Sign out failed. Please try again.",
      );
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="dashboard-signout">
      <button type="button" onClick={handleSignOut} disabled={isPending}>
        {isPending ? "Signing out…" : "Sign out"}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
