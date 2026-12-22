import { respond, type Env } from './app.ts';

export default {
  fetch: (request: Request, env: Env) => respond(request, env),
} satisfies ExportedHandler<Env>;
