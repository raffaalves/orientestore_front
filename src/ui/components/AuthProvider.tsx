"use client";

import { SaleorAuthProvider, useAuthChange } from "@saleor/auth-sdk/react";
import { invariant } from "ts-invariant";
import { createSaleorAuthClient } from "@saleor/auth-sdk";
import { useEffect, useState, type ReactNode } from "react";
import {
	type Client,
	Provider as UrqlProvider,
	cacheExchange,
	createClient,
	dedupExchange,
	fetchExchange,
} from "urql";

const saleorApiUrl = process.env.NEXT_PUBLIC_SALEOR_API_URL;
invariant(saleorApiUrl, "Missing NEXT_PUBLIC_SALEOR_API_URL env variable");

export const saleorAuthClient = createSaleorAuthClient({
	saleorApiUrl,
});

const makeUrqlClient = () => {
	return createClient({
		url: saleorApiUrl,
		suspense: true,
		// requestPolicy: "cache-first",
		fetch: (input, init) => saleorAuthClient.fetchWithAuth(input as NodeJS.fetch.RequestInfo, init),
		exchanges: [dedupExchange, cacheExchange, fetchExchange],
	});
};

// Oriente: o login do PDV vale só para o dia em que foi feito (a equipe entra
// 1x ao dia). Na virada do dia o caixa volta para a tela de login. O Saleor
// mantém o login por 30 dias, mas esse prazo é global (Dashboard e clientes da
// loja online), por isso a regra fica aqui.
const LOGIN_DIA_KEY = "oriente:pdv:login-dia";
const hoje = () => new Date().toLocaleDateString("sv"); // AAAA-MM-DD no fuso do computador

export function marcarLoginDoDia() {
	try {
		localStorage.setItem(LOGIN_DIA_KEY, hoje());
	} catch {}
}

function verificarLoginDoDia() {
	try {
		const dia = localStorage.getItem(LOGIN_DIA_KEY);
		if (!dia) return marcarLoginDoDia(); // sessão anterior à regra: vale até o fim de hoje
		if (dia !== hoje()) {
			localStorage.removeItem(LOGIN_DIA_KEY);
			saleorAuthClient.signOut();
		}
	} catch {}
}

export function AuthProvider({ children }: { children: ReactNode }) {
	invariant(saleorApiUrl, "Missing NEXT_PUBLIC_SALEOR_API_URL env variable");

	const [urqlClient, setUrqlClient] = useState<Client>(() => makeUrqlClient());
	useAuthChange({
		saleorApiUrl,
		onSignedOut: () => {
			setUrqlClient(makeUrqlClient());
		},
		onSignedIn: () => {
			// Não marca o dia aqui: renovação automática do token também dispara.
			setUrqlClient(makeUrqlClient());
		},
	});

	useEffect(() => {
		verificarLoginDoDia();
		const timer = window.setInterval(verificarLoginDoDia, 60_000);
		const aoVoltar = () => document.visibilityState === "visible" && verificarLoginDoDia();
		document.addEventListener("visibilitychange", aoVoltar);
		return () => {
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", aoVoltar);
		};
	}, []);

	return (
		<SaleorAuthProvider client={saleorAuthClient}>
			<UrqlProvider value={urqlClient}>{children}</UrqlProvider>
		</SaleorAuthProvider>
	);
}
