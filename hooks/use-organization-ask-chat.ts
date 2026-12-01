"use client";

import { useState } from "react";
import { DefaultChatTransport } from "ai";
import { useChat } from "@ai-sdk/react";
import type { AskUIMessage } from "@/lib/knowledge/types";

// The organization ask is read only and has no tools. Messages stay in this client hook for the
// session; nothing is persisted.
export function useOrganizationAskChat() {
  const [transport] = useState(
    () =>
      new DefaultChatTransport({
        api: "/api/ask",
        body: () => ({ scope: "organization" }),
      })
  );

  return useChat<AskUIMessage>({ transport });
}

export type OrganizationAskChat = ReturnType<typeof useOrganizationAskChat>;
