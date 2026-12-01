"use client";

import { useState } from "react";
import Image from "next/image";
import { Send, Square, Wand2 } from "lucide-react";
import { isToolUIPart, isDynamicToolUIPart } from "ai";
import type { WorkspaceAgentChat } from "@/hooks/use-workspace-agent-chat";
import type { OrganizationAskChat } from "@/hooks/use-organization-ask-chat";
import { Button } from "@/components/ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { MicButton } from "@/components/MicButton";
import { AskConversation } from "@/components/ask/AskSources";
import { cn, submitOnEnter } from "@/lib/utils";

export type AgentMode = "workspace" | "organization";

function WorkspaceMessages({ messages }: { messages: WorkspaceAgentChat["messages"] }) {
  return (
    <>
      {messages.map((message) => (
        <div
          key={message.id}
          className={`max-w-[85%] space-y-1.5 rounded-lg px-3 py-2 text-sm ${
            message.role === "user"
              ? "ml-auto bg-primary text-primary-foreground"
              : "bg-muted/50 text-foreground"
          }`}
        >
          {message.parts.map((part, index) => {
            if (part.type === "reasoning") {
              const isStreaming = part.state === "streaming";
              return (
                <div key={index}>
                  <div className="mb-1 flex items-center gap-1.5">
                    <Wand2
                      className={`h-3 w-3 shrink-0 text-primary ${isStreaming ? "animate-pulse" : ""}`}
                    />
                    <span className="text-[10px] font-medium uppercase tracking-wider text-primary/80">
                      {part.text ? "Agent reasoning" : "Thinking..."}
                    </span>
                  </div>
                  {part.text && (
                    <p className="text-[12px] leading-relaxed text-muted-foreground">
                      {part.text}
                      {isStreaming && (
                        <span className="ml-0.5 inline-block h-3 w-0.5 animate-pulse align-middle bg-primary/70" />
                      )}
                    </p>
                  )}
                </div>
              );
            }
            if (part.type === "text") return <span key={index}>{part.text}</span>;
            if (isToolUIPart(part) || isDynamicToolUIPart(part)) {
              const toolName = isDynamicToolUIPart(part)
                ? part.toolName
                : part.type.replace(/^tool-/, "");
              return (
                <div
                  key={index}
                  className="rounded-md bg-background/50 px-2 py-1 text-xs text-muted-foreground"
                >
                  {part.state === "output-available" ? "✓" : "…"} {toolName}
                </div>
              );
            }
            return null;
          })}
        </div>
      ))}
    </>
  );
}

export function AgentChatPanel({
  workspaceChat,
  organizationChat,
  mode,
  onModeChange,
  isReady,
}: {
  workspaceChat: WorkspaceAgentChat;
  organizationChat: OrganizationAskChat;
  mode: AgentMode;
  onModeChange: (mode: AgentMode) => void;
  isReady: boolean;
}) {
  const [input, setInput] = useState("");
  const isOrganization = mode === "organization";

  const messages = isOrganization ? organizationChat.messages : workspaceChat.messages;
  const status = isOrganization ? organizationChat.status : workspaceChat.status;
  const error = isOrganization ? organizationChat.error : workspaceChat.error;
  const isBusy = status === "submitted" || status === "streaming";
  const canSend = isOrganization || isReady;

  const handleSend = () => {
    const trimmed = input.trim();
    // Enter must not send mid-response either: a second request running alongside the first
    // makes the SDK re-add the in-progress assistant message, duplicating its id.
    if (!trimmed || !canSend || isBusy) return;

    if (isOrganization) organizationChat.sendMessage({ text: trimmed });
    else workspaceChat.sendMessage({ text: trimmed });

    setInput("");
  };

  const handleStop = () => {
    if (isOrganization) organizationChat.stop();
    else workspaceChat.stop();
  };

  return (
    // A resizable group of its own, laid over the workspace below the header, so opening the chat
    // doesn't resize the doc and canvas. The empty left panel lets clicks through to the editors;
    // only the handle and the chat itself take them. Sizes are in px.
    <div className="pointer-events-none fixed inset-x-0 top-14 bottom-0 z-30">
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel />
        <ResizableHandle className="pointer-events-auto" />
        <ResizablePanel
          defaultSize={360}
          minSize={280}
          maxSize={640}
          className="pointer-events-auto flex flex-col border-l border-border bg-card shadow-2xl"
        >
          <div className="shrink-0 border-b border-border/60 px-4 py-2.5">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Image src="/brand/mascot-dark.png" alt="" width={18} height={18} className="size-4.5" />
              Omshukla Agent
            </div>

            <div
              role="group"
              aria-label="Agent scope"
              className="mt-2 flex rounded-lg border border-white/10 bg-white/3 p-0.5"
            >
              <button
                type="button"
                onClick={() => onModeChange("workspace")}
                aria-pressed={!isOrganization}
                className={cn(
                  "flex-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors",
                  !isOrganization
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                This workspace
              </button>
              <button
                type="button"
                onClick={() => onModeChange("organization")}
                aria-pressed={isOrganization}
                className={cn(
                  "flex-1 rounded-md px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors",
                  isOrganization
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                Whole organization
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {isOrganization ? (
              messages.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Ask one question across every workspace you can access. The answer cites the
                  doc blocks and canvas shapes it used, and each source opens in a new tab.
                </p>
              ) : (
                <AskConversation messages={messages} isStreaming={status === "streaming"} />
              )
            ) : messages.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Ask the agent to draw a diagram, write or edit the doc, or both. Say
                &ldquo;in the doc&rdquo; or &ldquo;on the canvas&rdquo; to keep it to one side.
              </p>
            ) : (
              <WorkspaceMessages messages={messages} />
            )}

            {isBusy && (isOrganization ? status === "submitted" : true) && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="inline-flex gap-0.5">
                  <span className="size-1 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.3s]" />
                  <span className="size-1 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.15s]" />
                  <span className="size-1 animate-bounce rounded-full bg-muted-foreground" />
                </span>
                {isOrganization ? "Searching sources..." : "Thinking..."}
              </p>
            )}

            {error && (
              <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                {isOrganization ? error.message : "Something went wrong. Try sending that again."}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-end gap-2 border-t border-border/60 p-3">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={submitOnEnter(handleSend)}
              placeholder={isOrganization ? "Ask across your workspaces..." : "Ask the agent..."}
              rows={1}
              disabled={!canSend}
              className="max-h-32 flex-1 resize-none rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus:border-ring disabled:opacity-50"
            />
            <MicButton value={input} onChange={setInput} disabled={!canSend} />
            {isBusy ? (
              <Button size="icon" variant="secondary" onClick={handleStop} aria-label="Stop">
                <Square className="size-3.5" />
              </Button>
            ) : (
              <Button
                size="icon"
                onClick={handleSend}
                disabled={!input.trim() || !canSend}
                aria-label={isOrganization ? "Ask organization" : "Send to agent"}
              >
                <Send className="size-4" />
              </Button>
            )}
          </div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}
