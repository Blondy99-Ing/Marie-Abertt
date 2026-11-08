"use client";
import { useEffect } from "react";
import { useEdu } from "@/lib/store";
import { workspaceRepository } from "@/lib/mock-db";

export function DatabaseBridge() {
  useEffect(
    () =>
      useEdu.subscribe((state) => {
        const payload = {
          nodes: state.nodes,
          teachers: state.teachers,
          subjects: state.subjects,
          rooms: state.rooms,
          sessions: state.sessions,
          campaign: state.campaign,
          theme: state.theme,
          published: state.published,
        };
        void workspaceRepository.save(payload).catch(() => undefined);
      }),
    [],
  );
  return null;
}
