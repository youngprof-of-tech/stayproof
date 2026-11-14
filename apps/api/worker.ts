import { d1Readiness } from "./adapters/d1";
import { handleApi } from "./http";

interface Env {
  DB: D1Database;
}

export default {
  fetch(request, env) {
    return handleApi(request, d1Readiness(env.DB));
  },
} satisfies ExportedHandler<Env>;
