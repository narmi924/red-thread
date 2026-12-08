// One small interface over Relate, so the same town runs in the browser (WASM) and in Node.
export type Row = Record<string, any>;
export type Params = Record<string, unknown>;

export interface Graph {
  run(query: string, params?: Params): Row[];
}

// Browser build: db.execute returns a JSON envelope; errors come back in `error`, not as throws.
export function wasmGraph(db: { execute(q: string, p: string | null): string }): Graph {
  return {
    run(query, params) {
      const r = JSON.parse(db.execute(query, params ? JSON.stringify(params) : null));
      if (r.error) throw new Error(`${r.error}\n--- in ---\n${query}`);
      return r.rows ?? [];
    },
  };
}

// Node build (@relate/relate): connection.query returns { rows }.
export function nodeGraph(conn: { query(q: string, p?: Params): { rows: Row[] } }): Graph {
  return {
    run(query, params) {
      try {
        return conn.query(query, params ?? {}).rows;
      } catch (e: any) {
        throw new Error(`${e.message}\n--- in ---\n${query}`);
      }
    },
  };
}
