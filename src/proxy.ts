import { NextResponse, type NextRequest } from "next/server";

/** Send visitors without a session to the login screen. (An optimistic check: the API routes
 * verify the signed session themselves.) */
export function proxy(request: NextRequest) {
  if (!request.cookies.get("hb_session")) return NextResponse.redirect(new URL("/login", request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/", "/customers/:path*", "/bills/:path*", "/suppliers/:path*", "/settings/:path*", "/onboarding"],
};
