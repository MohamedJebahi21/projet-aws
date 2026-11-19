// AWS Native Deployment: Supabase client mock
// All authentication and persistence is handled by CineTrekker AWS backend & localStorage.

function createQueryBuilder(table: string) {
  const state = {
    table,
    filters: [] as Array<{ col: string; val: unknown }>,
    order: null as unknown,
    limitVal: null as number | null,
    singleMode: false,
  };

  const builder: any = {
    select: (_cols?: string) => builder,
    insert: (rows: any) => {
      try {
        const key = `cinetrekker_aws_${table}`;
        const existing = JSON.parse(localStorage.getItem(key) || "[]");
        const newRows = Array.isArray(rows) ? rows : [rows];
        localStorage.setItem(key, JSON.stringify([...existing, ...newRows]));
      } catch {}
      return builder;
    },
    upsert: (rows: any, _options?: any) => {
      try {
        const key = `cinetrekker_aws_${table}`;
        const existing = JSON.parse(localStorage.getItem(key) || "[]");
        const newRows = Array.isArray(rows) ? rows : [rows];
        localStorage.setItem(key, JSON.stringify([...existing, ...newRows]));
      } catch {}
      return builder;
    },
    update: (values: any) => {
      try {
        const key = `cinetrekker_aws_${table}`;
        const existing = JSON.parse(localStorage.getItem(key) || "[]");
        const updated = existing.map((row: any) => ({ ...row, ...values }));
        localStorage.setItem(key, JSON.stringify(updated));
      } catch {}
      return builder;
    },
    delete: () => builder,
    eq: (col: string, val: unknown) => {
      state.filters.push({ col, val });
      return builder;
    },
    in: (_col: string, _vals: unknown[]) => builder,
    is: (_col: string, _val: unknown) => builder,
    or: (_condition: string) => builder,
    order: (_col: string, _opts?: any) => builder,
    range: (_from: number, _to: number) => builder,
    limit: (n: number) => {
      state.limitVal = n;
      return builder;
    },
    single: () => {
      state.singleMode = true;
      return builder;
    },
    then: (resolve: (val: any) => any, reject?: (err: any) => any) => {
      try {
        const key = `cinetrekker_aws_${table}`;
        let items = JSON.parse(localStorage.getItem(key) || "[]");
        for (const f of state.filters) {
          items = items.filter((item: any) => item[f.col] === f.val);
        }
        const data = state.singleMode ? (items[0] ?? null) : items;
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      } catch {
        return Promise.resolve({ data: state.singleMode ? null : [], error: null }).then(resolve, reject);
      }
    },
    catch: (reject: (err: any) => any) => {
      return Promise.resolve({ data: state.singleMode ? null : [], error: null }).catch(reject);
    },
  };

  return builder;
}

export const supabase: any = {
  from: (table: string) => createQueryBuilder(table),
  auth: {
    getSession: () => Promise.resolve({ data: { session: null }, error: null }),
    getUser: () => Promise.resolve({ data: { user: null }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    signUp: () => Promise.resolve({ data: null, error: new Error("Please use AWS Native Sign Up") }),
    signInWithPassword: () => Promise.resolve({ data: null, error: new Error("Please use AWS Native Sign In") }),
    signOut: () => Promise.resolve({ error: null }),
    signInWithOAuth: () => Promise.resolve({ data: null, error: new Error("OAuth not available on AWS deployment") }),
    resetPasswordForEmail: () => Promise.resolve({ data: null, error: null }),
  },
  channel: (_name: string) => ({
    on: () => ({
      subscribe: () => ({ unsubscribe: () => {} }),
    }),
    subscribe: () => ({ unsubscribe: () => {} }),
  }),
  storage: {
    from: (_bucket: string) => ({
      upload: () => Promise.resolve({ data: null, error: null }),
      getPublicUrl: (path: string) => ({ data: { publicUrl: path } }),
    }),
  },
};
