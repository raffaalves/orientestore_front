import { NextResponse, type NextRequest } from "next/server";

/**
 * atacado.orientestore.com.br usa o mesmo app do PDV: a raiz abre o PDV de
 * atacado (/atacado) e o login vai para o login do atacado. No domínio do PDV
 * o atacado também fica acessível em /atacado.
 */
export function middleware(request: NextRequest) {
	const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
	if (!host.startsWith("atacado.")) return NextResponse.next();
	const { pathname } = request.nextUrl;
	if (pathname === "/") {
		return NextResponse.rewrite(new URL("/atacado", request.url));
	}
	if (pathname === "/login") {
		return NextResponse.redirect(new URL("/atacado/login", request.url));
	}
	return NextResponse.next();
}

export const config = { matcher: ["/", "/login"] };
