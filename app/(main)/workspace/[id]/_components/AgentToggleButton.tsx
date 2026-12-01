"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AgentChatPanel, type AgentMode } from "./AgentChatPanel";
import { useWorkspaceEditors } from "@/components/WorkspaceEditorsContext";
import { useWorkspaceAgentChat } from "@/hooks/use-workspace-agent-chat";
import { useOrganizationAskChat } from "@/hooks/use-organization-ask-chat";

// Owns the open/closed state for the agent chat panel — needs a client boundary since
// page.tsx is a server component, so this is the button plus the panel it toggles. Both chat
// hooks are created here (not inside AgentChatPanel) and kept mounted even while closed, so
// closing/reopening the panel doesn't wipe either conversation.
export function AgentToggleButton({
  workspaceId,
  initialPrompt,
}: {
  workspaceId: string;
  initialPrompt?: string;
}) {
  const [isOpen, setIsOpen] = useState(!!initialPrompt);
  const [mode, setMode] = useState<AgentMode>("workspace");
  const { canvasEditor, docEditor } = useWorkspaceEditors();
  const workspaceChat = useWorkspaceAgentChat(workspaceId, { canvasEditor, docEditor });
  const organizationChat = useOrganizationAskChat();
  const router = useRouter();
  const pathname = usePathname();
  const promptSent = useRef(false);

  // A prompt from the dashboard is sent once both editors are ready, so the agent sees both
  // surfaces. It's then dropped from the URL so a refresh doesn't send it again.
  useEffect(() => {
    if (!initialPrompt || promptSent.current || !canvasEditor || !docEditor) return;
    promptSent.current = true;
    workspaceChat.sendMessage({ text: initialPrompt });
    router.replace(pathname, { scroll: false });
  }, [initialPrompt, canvasEditor, docEditor, workspaceChat, router, pathname]);

  return (
    <>
      <Button size="sm" className="gap-1.5" onClick={() => setIsOpen((value) => !value)}>
        {isOpen ? (
          <>
            <X className="size-4" />
            Close
          </>
        ) : (
          <>
            <Image src="/brand/mascot.png" alt="" width={16} height={16} className="size-4" />
            Ask Agent
          </>
        )}
      </Button>
      {isOpen && (
        <AgentChatPanel
          workspaceChat={workspaceChat}
          organizationChat={organizationChat}
          mode={mode}
          onModeChange={setMode}
          isReady={!!canvasEditor || !!docEditor}
        />
      )}
    </>
  );
}
