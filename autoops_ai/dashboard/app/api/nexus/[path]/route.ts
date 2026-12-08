import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Context = { params: Promise<{ path: string }> };

async function proxy(request: NextRequest, path: string) {
  if (!/^[a-z_]{1,24}$/.test(path)) {
    return Response.json({ error: "Unknown Nexus route." }, { status: 404 });
  }
  const port = Number(process.env.NEXUS_API_PORT ?? 8747);
  const destination = new URL(`http://127.0.0.1:${port}/${path}`);
  destination.search = request.nextUrl.search;
  const headers = new Headers();
  for (const name of ["content-type", "origin", "x-nexus-operator"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  try {
    const upstream = await fetch(destination, {
      method: request.method,
      headers,
      body: request.method === "POST" ? await request.text() : undefined,
      cache: "no-store",
      signal: request.signal,
      redirect: "error",
    });
    const responseHeaders = new Headers({ "Cache-Control": "no-store, no-transform" });
    for (const name of ["content-type", "content-disposition", "x-accel-buffering", "x-content-type-options"]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch {
    return Response.json({ error: "The Nexus workload API is unavailable." }, { status: 502 });
  }
}

export async function GET(request: NextRequest, { params }: Context) {
  return proxy(request, (await params).path);
}

export async function POST(request: NextRequest, { params }: Context) {
  return proxy(request, (await params).path);
}
