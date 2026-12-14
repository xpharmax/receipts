import { sessionResponse } from "../../lib/workspace.mjs";

export default async (request: Request) => {
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405, headers: { Allow: "POST" } });
  }
  return sessionResponse(request);
};

export const config = { path: "/api/session" };
