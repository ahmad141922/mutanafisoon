/** Minimal D1 typings (the subset this Worker uses), so no extra type package is needed. */
export interface D1Result<T = unknown> {
  results: T[];
  success: boolean;
  meta: { changes?: number; [k: string]: unknown };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(column?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = unknown>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}
