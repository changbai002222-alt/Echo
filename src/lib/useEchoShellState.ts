"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, type HealthResponse, type PersonaRecord } from "./echo-client";

const STORAGE_KEY = "echo_selected_persona_id";

export function useEchoShellState() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [personas, setPersonas] = useState<PersonaRecord[]>([]);
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshShell = useCallback(async () => {
    try {
      setError(null);
      const [h, p] = await Promise.all([
        apiFetch<HealthResponse>("/api/health"),
        apiFetch<{ personas: PersonaRecord[] }>("/api/personas"),
      ]);
      setHealth(h);
      setPersonas(p.personas);

      const saved =
        typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) || "" : "";
      const validSaved = p.personas.find((x) => x.id === saved)?.id;
      const nextId = validSaved || p.personas[0]?.id || "";
      setSelectedPersonaId(nextId);
      if (nextId && typeof window !== "undefined") {
        window.localStorage.setItem(STORAGE_KEY, nextId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshShell();
  }, [refreshShell]);

  const selectPersona = useCallback((id: string) => {
    setSelectedPersonaId(id);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, id);
    }
  }, []);

  const seedDemo = useCallback(async () => {
    setSeeding(true);
    try {
      await apiFetch<{ seeded: boolean; personaId: string }>("/api/seed", {
        method: "POST",
      });
      await refreshShell();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSeeding(false);
    }
  }, [refreshShell]);

  const currentPersona = personas.find((p) => p.id === selectedPersonaId) ?? null;

  return {
    health,
    personas,
    selectedPersonaId,
    currentPersona,
    selectPersona,
    refreshShell,
    seedDemo,
    loading,
    seeding,
    error,
  };
}
