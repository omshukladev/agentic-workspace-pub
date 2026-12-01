"use client";

import { useState } from "react";
import { ArrowUp, MessageSquareQuote, Plus, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MicButton } from "@/components/MicButton";
import { AskConversation } from "@/components/ask/AskSources";
import { useOrganizationAskChat } from "@/hooks/use-organization-ask-chat";
import { submitOnEnter } from "@/lib/utils";

const EXAMPLE_QUESTIONS = [
  "What did we decide about the payments retry policy?",
  "Which workspaces mention onboarding metrics?",
  "Summarize the blog database schema",
];

// One shot questions across the active organization (or personal workspaces). It never creates a
// workspace; the route resolves the scope and streams a cited answer.
export function DashboardAsk() {
  const [input, setInput] = useState("");
  const chat = useOrganizationAskChat();
  const busy = chat.status === "submitted" || chat.status === "streaming";
  const hasMessages = chat.messages.length > 0;

  const handleSend = () => {
    const question = input.trim();
    if (!question || busy) return;
    chat.sendMessage({ text: question });
    setInput("");
  };

  const handleReset = () => {
    if (busy) chat.stop();
    chat.setMessages([]);
    setInput("");
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="rounded-3xl border border-white/12 bg-card/80 p-3 text-left shadow-2xl shadow-black/40 backdrop-blur transition focus-within:border-primary/50 focus-within:ring-4 focus-within:ring-primary/10">
        <textarea
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={submitOnEnter(handleSend)}
          placeholder="e.g. What did we decide about the payments retry policy?"
          rows={2}
          disabled={busy}
          autoFocus
          className="field-sizing-content max-h-60 min-h-14 w-full resize-none bg-transparent px-2 pt-1 text-base leading-6 outline-none placeholder:text-muted-foreground/70"
        />
        <div className="mt-1 flex items-center justify-between gap-2 pl-2">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground/70">
            <MessageSquareQuote className="size-3.5" aria-hidden />
            Grounded in your docs and canvases, with sources
          </span>
          <div className="flex items-center gap-1.5">
            <MicButton value={input} onChange={setInput} disabled={busy} className="rounded-full" />
            {busy ? (
              <Button
                size="icon"
                variant="secondary"
                onClick={chat.stop}
                aria-label="Stop answering"
                className="rounded-full"
              >
                <Square className="size-3.5" />
              </Button>
            ) : (
              <Button
                size="icon"
                onClick={handleSend}
                disabled={!input.trim()}
                aria-label="Ask your organization"
                className="rounded-full shadow-lg shadow-primary/25"
              >
                <ArrowUp className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </div>

      {!hasMessages && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {EXAMPLE_QUESTIONS.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => setInput(example)}
              disabled={busy}
              className="rounded-full border border-white/10 bg-white/3 px-3.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              {example}
            </button>
          ))}
        </div>
      )}

      {hasMessages && (
        <div className="mt-6 rounded-2xl border border-white/10 bg-card/50 p-4 text-left shadow-xl shadow-black/20">
          <div className="mb-4 flex items-center justify-between gap-3">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Answer
            </p>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleReset}
              className="h-7 gap-1.5 text-xs text-muted-foreground"
            >
              <Plus className="size-3.5" aria-hidden />
              New question
            </Button>
          </div>

          <AskConversation messages={chat.messages} isStreaming={chat.status === "streaming"} />

          {chat.error && (
            <p className="mt-4 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
              {chat.error.message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
