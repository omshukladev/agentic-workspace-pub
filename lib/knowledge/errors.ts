// A Qdrant outage or a missing configuration must fail the ask closed (503), never produce an
// answer without sources. The route catches this type specifically.
export class KnowledgeUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "KnowledgeUnavailableError";
  }
}
