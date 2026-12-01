"use client";

import type { ReactNode } from "react";
import type { UIMessage } from "ai";
import {
  ArrowRight,
  Check,
  ExternalLink,
  FileText,
  FolderOpen,
  Search,
  Shapes,
  TriangleAlert,
} from "lucide-react";
import type { AskMeta, AskSource, AskSourcePreview } from "@/lib/knowledge/types";
import { askPartsFromMessage } from "@/lib/knowledge/types";
import { parseAnswerBlocks } from "./answer-blocks";

const SOURCE_LABELS: Record<AskSource["chunkType"], string> = {
  DOC_BLOCK: "Doc block",
  CANVAS_SHAPE: "Canvas shape",
  WORKSPACE_SUMMARY: "Summary",
};

const SOURCE_ICONS = {
  DOC_BLOCK: FileText,
  CANVAS_SHAPE: Shapes,
  WORKSPACE_SUMMARY: FolderOpen,
} satisfies Record<AskSource["chunkType"], typeof FileText>;

const CITATION_SPLIT = /(\[\d+(?:\s*,\s*\d+)*\])/;
const CITATION_ONLY = /^\[\d+(?:\s*,\s*\d+)*\]$/;
const CITATION_NUMBERS = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

function AnswerText({ text }: { text: string }) {
  return (
    <>
      {text.split(CITATION_SPLIT).map((part, index) =>
        CITATION_ONLY.test(part) ? (
          <span
            key={index}
            className="mx-0.5 inline-flex min-w-5 justify-center rounded bg-primary/15 px-1 text-[11px] font-semibold text-primary"
          >
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </>
  );
}

function AnswerBody({ text }: { text: string }) {
  const blocks = parseAnswerBlocks(text);

  return (
    <div className="space-y-3">
      {blocks.map((block, index) =>
        block.kind === "table" ? (
          <div key={index} className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                  {block.headers.map((header, cell) => (
                    <th key={cell} className="px-2 py-1.5 font-medium">
                      <AnswerText text={header} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIndex) => (
                  <tr key={rowIndex} className="border-b border-white/5 last:border-0">
                    {block.headers.map((_, cell) => (
                      <td
                        key={cell}
                        className={
                          cell === 0
                            ? "px-2 py-1.5 align-top font-medium text-foreground"
                            : "px-2 py-1.5 align-top text-muted-foreground"
                        }
                      >
                        <AnswerText text={row[cell] ?? ""} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p key={index} className="whitespace-pre-wrap">
            <AnswerText text={block.text} />
          </p>
        )
      )}
    </div>
  );
}

function citedSourceNumbers(text: string) {
  const numbers = new Set<number>();

  for (const match of text.matchAll(CITATION_NUMBERS)) {
    for (const value of match[1].split(",")) {
      const number = Number(value.trim());
      if (Number.isInteger(number)) numbers.add(number);
    }
  }

  return numbers;
}

function SourcePreview({ preview, snippet }: { preview?: AskSourcePreview; snippet: string }) {
  if (!preview) {
    return (
      <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-muted-foreground">
        {snippet}
      </span>
    );
  }

  if (preview.kind === "table") {
    const total = preview.columns.length + (preview.moreColumns ?? 0);

    return (
      <div className="mt-1.5 overflow-hidden rounded-lg border border-white/10 bg-black/10">
        <div className="flex items-center justify-between gap-2 bg-white/4 px-2 py-1">
          <span className="min-w-0 flex-1 truncate text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {preview.title}
          </span>
          <span className="shrink-0 text-[10px] text-muted-foreground/70">
            {total} {total === 1 ? "column" : "columns"}
          </span>
        </div>

        {preview.columns.length > 0 ? (
          <table className="w-full table-fixed border-collapse text-[10px]">
            <colgroup>
              <col className="w-[34%]" />
              <col className="w-[30%]" />
              <col className="w-[36%]" />
            </colgroup>
            <thead>
              <tr className="text-left text-[9px] uppercase tracking-wider text-muted-foreground/70">
                <th className="px-1.5 py-1 font-medium">Column</th>
                <th className="px-1.5 py-1 font-medium">Type</th>
                <th className="px-1.5 py-1 font-medium">Key</th>
              </tr>
            </thead>
            <tbody>
              {preview.columns.map((column) => (
                <tr key={column.name} className="border-t border-white/5">
                  <td className="break-words px-1.5 py-1 align-top font-medium text-foreground/90">
                    {column.name}
                  </td>
                  <td className="whitespace-nowrap px-1.5 py-1 align-top text-muted-foreground">
                    {column.type}
                  </td>
                  <td className="break-words px-1.5 py-1 align-top text-muted-foreground">
                    {column.key}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}

        {(preview.moreColumns ?? 0) > 0 ? (
          <div className="px-2 py-1 text-[10px] text-muted-foreground">
            +{preview.moreColumns} more columns
          </div>
        ) : null}

        {preview.relationships?.length ? (
          <div className="border-t border-white/5 px-2 py-1 text-[10px] leading-relaxed text-muted-foreground">
            {preview.relationships.join(" · ")}
          </div>
        ) : null}
      </div>
    );
  }

  if (preview.kind === "diagram") {
    return (
      <div className="mt-1.5 rounded-lg border border-white/10 bg-black/10 px-2 py-1.5">
        {preview.from && preview.to ? (
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground/90">{preview.from}</span>
            <ArrowRight className="size-3 shrink-0 text-primary/70" aria-hidden />
            <span className="font-medium text-foreground/90">{preview.to}</span>
          </div>
        ) : (
          <div className="text-[11px] text-muted-foreground">{preview.title}</div>
        )}
        {preview.label ? (
          <div className="mt-0.5 text-[11px] text-muted-foreground/80">&quot;{preview.label}&quot;</div>
        ) : null}
      </div>
    );
  }

  if (preview.kind === "summary") {
    return (
      <div className="mt-1.5 space-y-1.5">
        {preview.description ? (
          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            {preview.description}
          </p>
        ) : null}
        {preview.headings.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {preview.headings.map((heading, index) => (
              <span
                key={`${heading}-${index}`}
                className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-muted-foreground"
              >
                {heading}
              </span>
            ))}
          </div>
        ) : null}
        {preview.tables.length > 0 ? (
          <p className="text-[10px] text-muted-foreground/70">
            Canvas tables: {preview.tables.join(", ")}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-1.5 space-y-0.5">
      <div className="flex items-center gap-1.5">
        {preview.heading ? (
          <span className="truncate text-[10px] uppercase tracking-wider text-muted-foreground/80">
            {preview.heading}
          </span>
        ) : null}
        <span className="shrink-0 text-[10px] text-muted-foreground/60">{preview.blockType}</span>
      </div>
      {preview.excerpt ? (
        <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {preview.excerpt}
        </p>
      ) : null}
    </div>
  );
}

function TypingDots() {
  return (
    <span className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="inline-flex gap-0.5">
        <span className="size-1 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.3s]" />
        <span className="size-1 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.15s]" />
        <span className="size-1 animate-bounce rounded-full bg-muted-foreground" />
      </span>
      Searching sources...
    </span>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-warning">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
      <span>{children}</span>
    </div>
  );
}

export function AskSources({
  sources,
  meta,
  text,
  isStreaming = false,
}: {
  sources: AskSource[];
  meta?: AskMeta;
  text: string;
  isStreaming?: boolean;
}) {
  const hasText = text.trim().length > 0;
  const derivedWarning =
    !isStreaming &&
    hasText &&
    sources.length > 0 &&
    !/\[\d+(?:\s*,\s*\d+)*\]/.test(text);
  const citationWarning = meta?.citationWarning ?? derivedWarning;
  const showEmpty = !isStreaming && meta?.noResults === true;
  const hasMeta =
    Boolean(meta?.warnings?.length) ||
    Boolean(meta?.searchedWorkspaces?.length) ||
    Boolean(citationWarning);
  const cited = citedSourceNumbers(text);

  if (!sources.length && !showEmpty && !hasMeta) return null;

  return (
    <div className="space-y-2.5">
      {citationWarning && (
        <Notice>
          This answer has no verified source citation. Treat it as unverified and check the
          workspaces directly.
        </Notice>
      )}

      {meta?.warnings?.map((warning, index) => (
        <Notice key={`${index}-${warning}`}>{warning}</Notice>
      ))}

      {sources.length > 0 && (
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <Search className="size-3" aria-hidden />
            Sources
            <span className="rounded-full bg-white/5 px-1.5 py-0.5 text-[10px] normal-case tracking-normal">
              {sources.length}
            </span>
          </div>

          <ul className="space-y-2">
            {sources.map((source, index) => {
              const Icon = SOURCE_ICONS[source.chunkType];
              const isCited = cited.has(index + 1);

              return (
                <li key={source.chunkId}>
                  <a
                    href={source.href}
                    target="_blank"
                    rel="noreferrer"
                    data-testid="ask-source"
                    data-cited={isCited ? "true" : "false"}
                    aria-label={`Open ${SOURCE_LABELS[source.chunkType]} from ${source.workspaceName} in a new tab, ${isCited ? "cited in the answer" : "not cited in the answer"}`}
                    className="group flex gap-3 rounded-xl border border-white/10 bg-background/40 p-3 transition-colors hover:border-primary/40 hover:bg-white/3"
                  >
                    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-medium text-foreground">
                          {source.workspaceName}
                        </span>
                        <ExternalLink
                          className="ml-auto size-3 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                          aria-hidden
                        />
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          <Icon className="size-2.5" aria-hidden />
                          {SOURCE_LABELS[source.chunkType]}
                        </span>
                        {isCited ? (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                            <Check className="size-2.5" aria-hidden />
                            Cited
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-full border border-white/10 px-1.5 py-0.5 text-[10px] text-muted-foreground/60">
                            Not cited
                          </span>
                        )}
                      </div>

                      <SourcePreview preview={source.preview} snippet={source.snippet} />
                    </div>
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {showEmpty && (
        <p className="rounded-lg border border-dashed border-white/10 px-3 py-2 text-xs text-muted-foreground">
          No sources matched this question.
        </p>
      )}

      {meta?.searchedWorkspaces?.length ? (
        <p className="text-[11px] text-muted-foreground">
          Searched: {meta.searchedWorkspaces.map((workspace) => workspace.name).join(", ")}
        </p>
      ) : null}
    </div>
  );
}

export function AskMessage({ message, isStreaming }: { message: UIMessage; isStreaming: boolean }) {
  if (message.role === "user") {
    const text = message.parts
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n");

    return (
      <div className="ml-auto max-w-[85%] rounded-2xl bg-primary px-4 py-2.5 text-sm leading-relaxed text-primary-foreground">
        <span className="whitespace-pre-wrap">{text}</span>
      </div>
    );
  }

  if (message.role !== "assistant") return null;

  const { sources, meta, text } = askPartsFromMessage(message);

  return (
    <div className="space-y-3">
      <div
        data-testid="ask-answer"
        className="rounded-2xl border border-white/10 bg-card/60 px-4 py-3 text-sm leading-relaxed text-foreground"
      >
        {text ? (
          <AnswerBody text={text} />
        ) : isStreaming ? (
          <TypingDots />
        ) : null}
      </div>

      <AskSources sources={sources} meta={meta} text={text} isStreaming={isStreaming} />
    </div>
  );
}

export function AskConversation({
  messages,
  isStreaming,
}: {
  messages: UIMessage[];
  isStreaming: boolean;
}) {
  const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");

  return (
    <div className="space-y-5" aria-live="polite">
      {messages.map((message) => (
        <AskMessage
          key={message.id}
          message={message}
          isStreaming={isStreaming && message.id === lastAssistant?.id}
        />
      ))}
    </div>
  );
}
