import { CatalogError, SkillsCatalog } from './catalog.ts';

type Dispose = () => Promise<void>;
interface HostContext {
  effect(register: () => Dispose, label: string): void;
  connection: {
    fetch: {
      register(route: {
        path: string;
        methods: ['GET'];
        requestBody: 'buffered';
        fetch: (request: Request) => Promise<Response>;
      }): Dispose;
    };
  };
}

export const inject = ['connection'];

export function apply(ctx: HostContext): void {
  const catalog = new SkillsCatalog();
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/dsh-skill-manager/search',
    methods: ['GET'],
    requestBody: 'buffered',
    async fetch(request) {
      const query = new URL(request.url).searchParams.get('q') ?? '';
      try {
        return Response.json({ skills: await catalog.search(query, request.signal) }, {
          headers: { 'Cache-Control': 'no-store' },
        });
      } catch (error) {
        const invalid = error instanceof CatalogError && error.code === 'invalid-query';
        return Response.json({ error: invalid ? 'invalid-query' : 'unavailable' }, {
          status: invalid ? 400 : 502,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    },
  }), 'dsh-skill-manager: Skills.sh search');
}
