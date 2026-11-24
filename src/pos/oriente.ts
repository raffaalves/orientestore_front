import { type PaymentMethod } from "./config";
import { saleorAuthClient } from "@/ui/components/AuthProvider";

/** Endpoints do app Oriente no backend (proxy em next.config.js). */
async function get<T>(path: string): Promise<T> {
	let response: Response;
	try {
		// O SDK só envia o token para a URL do GraphQL (o "iss" do token); o
		// /oriente-api é um proxy na mesma origem para o mesmo backend.
		response = await saleorAuthClient.fetchWithAuth(
			`/oriente-api/${path}`,
			{ cache: "no-store" },
			{ allowPassingTokenToThirdPartyDomains: true },
		);
	} catch {
		throw new Error("Sem conexão com o servidor.");
	}
	const body = (await response.json().catch(() => ({}))) as T & { erro?: string };
	if (!response.ok) throw new Error(body.erro || `Erro ${response.status}`);
	return body;
}

export type Seller = { email: string; nome: string };

export const fetchSellers = (channelSlug: string) =>
	get<{ vendedores: Seller[] }>(`pdv/vendedores?canal=${encodeURIComponent(channelSlug)}`).then(
		(d) => d.vendedores,
	);

export type CashbackTier = { ate: string | null; percentual: string };

export type CashbackInfo = {
	ativo: boolean;
	validade_dias: number;
	faixas: CashbackTier[];
	saldo?: string;
	creditos?: { saldo: string; expira_em: string; dias: number }[];
};

export const fetchCashback = (customerId?: string) =>
	get<CashbackInfo>(customerId ? `pdv/cashback?cliente=${encodeURIComponent(customerId)}` : "pdv/cashback");

/** Mesma regra do backend (oriente/cashback.py): primeira faixa com "ate" >= valor. */
export function cashbackPercent(amount: number, tiers: CashbackTier[]): number {
	for (const tier of tiers) {
		if (tier.ate == null || amount <= Number(tier.ate)) return Number(tier.percentual);
	}
	return 0;
}

export const fetchPaymentMethods = () =>
	get<{ formas: PaymentMethod[] }>("pdv/pagamentos").then((d) => d.formas);

/** Código de barras EAN-13 (leitor) -> SKU da variante. `null` se não existir. */
export const findSkuByBarcode = (code: string) =>
	get<{ sku: string }>(`pdv/codigo-barras?codigo=${encodeURIComponent(code)}`)
		.then((d) => d.sku)
		.catch(() => null);
