"use client";

import { useEffect, useRef, useState } from "react";
import { useUser } from "@clerk/nextjs";
import * as Y from "yjs";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/mantine";
import "@blocknote/mantine/style.css";
import type { Block } from "@blocknote/core";
import { CollaborationExtension } from "@blocknote/core/yjs";
import { saveDocContent } from "@/actions/doc";
import type { Prisma } from "@/lib/generated/prisma/client";
import { useCollaborativeDoc } from "@/hooks/use-collaborative-doc";
import { useWorkspaceEditors } from "@/components/WorkspaceEditorsContext";
import type { SupabaseYjsProvider } from "@/lib/supabase-yjs-provider";
import { toBase64 } from "@/lib/base64";
import { colorForUser } from "@/lib/utils";
import { omshuklaDarkTheme } from "@/lib/blocknote-theme";

const SAVE_DEBOUNCE_MS = 1000;

type DocEditorProps = {
  workspaceId: string;
  initialContent: Block[] | null;
  initialState: string | null;
  highlightBlockId?: string;
};

export function DocEditor({
  workspaceId,
  initialContent,
  initialState,
  highlightBlockId,
}: DocEditorProps) {
  const { user } = useUser();
  const collab = useCollaborativeDoc(workspaceId, initialState);

  if (!collab || !user) {
    return <div className="p-6 text-sm text-muted-foreground">Loading document...</div>;
  }

  return (
    <CollaborativeEditor
      workspaceId={workspaceId}
      initialContent={initialContent}
      highlightBlockId={highlightBlockId}
      doc={collab.doc}
      provider={collab.provider}
      user={{ name: user.fullName ?? user.username ?? "Anonymous", color: colorForUser(user.id) }}
    />
  );
}

// Split out so the editor is only created once the shared doc is ready — BlockNote binds to
// the Yjs fragment at creation time.
function CollaborativeEditor({
  workspaceId,
  initialContent,
  highlightBlockId,
  doc,
  provider,
  user,
}: Omit<DocEditorProps, "initialState"> & {
  doc: Y.Doc;
  provider: SupabaseYjsProvider;
  user: { name: string; color: string };
}) {
  const fragment = doc.getXmlFragment("document-store");
  const editor = useCreateBlockNote({
    extensions: [CollaborationExtension({ fragment, user, provider })],
  });
  const containerRef = useRef<HTMLDivElement>(null);
  const [missingBlockId, setMissingBlockId] = useState<string | null>(null);

  // A citation link opens the doc with ?block=<id>. Wait for the editor to render, then scroll
  // the block into view and give it a short highlight. If it never appears, say so rather than
  // silently scrolling nowhere.
  useEffect(() => {
    if (!highlightBlockId) return;
    const container = containerRef.current;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let rule: HTMLStyleElement | null = null;

    const blockElement = () =>
      container?.querySelector<HTMLElement>(`[data-id="${CSS.escape(highlightBlockId)}"]`);

    const findBlock = () => {
      if (cancelled) return;

      const block = editor.getBlock(highlightBlockId);
      const element = blockElement();

      if (!block || !element) {
        attempts += 1;
        if (attempts >= 24) {
          setMissingBlockId(highlightBlockId);
          return;
        }
        timer = setTimeout(findBlock, 125);
        return;
      }

      setMissingBlockId(null);
      element.scrollIntoView({ behavior: "smooth", block: "center" });

      // The editor rebuilds the block element as the collaborative doc settles, which drops a
      // class added to the old node. A rule keyed to the block id lights whichever node is
      // rendered during the highlight window instead.
      container?.classList.add("knowledge-highlight-active");
      rule = document.createElement("style");
      rule.textContent = `.bn-block-outer[data-id="${CSS.escape(highlightBlockId)}"] { border-radius: 6px; animation: knowledge-highlight 2.8s ease-out; }`;
      document.head.appendChild(rule);

      timer = setTimeout(() => {
        rule?.remove();
        container?.classList.remove("knowledge-highlight-active");
      }, 2800);
    };

    timer = setTimeout(() => {
      setMissingBlockId((current) => (current === highlightBlockId ? null : current));
      findBlock();
    }, 120);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      rule?.remove();
      container?.classList.remove("knowledge-highlight-active");
    };
  }, [editor, highlightBlockId]);

  // Publish the live editor so the Share dialog can export it.
  const { setDocEditor } = useWorkspaceEditors();
  useEffect(() => {
    setDocEditor(editor);
    return () => setDocEditor(null);
  }, [editor, setDocEditor]);

  // Docs saved before collaboration existed only have JSON — import it once into the shared doc.
  useEffect(() => {
    if (fragment.length === 0 && initialContent?.length) {
      editor.replaceBlocks(editor.document, initialContent);
    }
  }, [editor, fragment, initialContent]);

  // Save only our own edits (remote ones are saved by whoever made them). The server merges
  // the state, and also keeps a readable JSON copy for server-side features.
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const save = () => {
      timeout = undefined;
      const content = JSON.parse(JSON.stringify(editor.document)) as Prisma.InputJsonValue;
      saveDocContent(workspaceId, toBase64(Y.encodeStateAsUpdate(doc)), content);
    };
    const handleUpdate = (_update: Uint8Array, origin: unknown) => {
      if (origin === provider) return;
      clearTimeout(timeout);
      timeout = setTimeout(save, SAVE_DEBOUNCE_MS);
    };

    doc.on("update", handleUpdate);
    return () => {
      doc.off("update", handleUpdate);
      // Flush a pending save rather than dropping the last edits when leaving the page.
      if (timeout) {
        clearTimeout(timeout);
        save();
      }
    };
  }, [doc, editor, provider, workspaceId]);

  return (
    <div className="flex h-full flex-col">
      {missingBlockId === highlightBlockId && (
        <p className="mx-4 mt-4 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
          That doc block no longer exists. It may have been deleted or changed after this answer
          was generated.
        </p>
      )}
      <div ref={containerRef} className="min-h-0 flex-1 overflow-y-auto pt-6">
        <BlockNoteView editor={editor} theme={omshuklaDarkTheme} />
      </div>
    </div>
  );
}
