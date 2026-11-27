"use client";

import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { authManager } from "@/lib/auth";

export default function AuthCallbackPage() {
  const [error, setError] = useState("");
  useEffect(() => {
    authManager()
      .signinRedirectCallback()
      .then(() => window.location.replace("/"))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Connexion impossible"));
  }, []);
  return (
    <main className="grid min-h-[70vh] place-items-center p-6 text-center">
      <div>
        <LoaderCircle className="mx-auto size-10 animate-spin text-brand-600" />
        <h1 className="mt-4 text-xl font-bold text-ink">Connexion à EduPlan</h1>
        <p className="mt-2 text-sm text-muted">{error || "Validation de votre identité…"}</p>
      </div>
    </main>
  );
}
