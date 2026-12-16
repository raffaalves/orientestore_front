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

/** POST com o token do operador (mesma autenticação do get). */
async function post<T>(path: string, body: unknown): Promise<T> {
	let response: Response;
	try {
		response = await saleorAuthClient.fetchWithAuth(
			`/oriente-api/${path}`,
			{
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(body),
				cache: "no-store",
			},
			{ allowPassingTokenToThirdPartyDomains: true },
		);
	} catch {
		throw new Error("Sem conexão com o servidor.");
	}
	const data = (await response.json().catch(() => ({}))) as T & { erro?: string };
	if (!response.ok) throw new Error(data.erro || `Erro ${response.status}`);
	return data;
}

export type Authorizer = { email: string; nome: string };

/**
 * Senha PDV de gerente/administrador para desconto manual na finalização.
 * O backend identifica quem autorizou pela senha (oriente/pos.py).
 */
export const authorizeDiscount = (channelSlug: string, pin: string, value: number) =>
	post<{ autorizador: Authorizer }>("pdv/autorizar-desconto", {
		canal: channelSlug,
		senha: pin,
		valor: value.toFixed(2),
	}).then((d) => d.autorizador);

export type Nfce = {
	status: "autorizado";
	numero: string;
	serie: string;
	chave: string;
	cpf: string | null;
	qrcode_url: string | null;
	url_consulta: string | null;
	/** Ambiente de testes da SEFAZ: nota sem valor fiscal. */
	homologacao: boolean;
	/** DANFE NFC-e (HTML da Focus NFe) para impressão; vazio se não baixou. */
	danfe_html: string;
};

/**
 * Emite a NFC-e de um pedido já finalizado (oriente/nfce.py). Se o pedido já
 * tem nota autorizada, devolve a mesma (reimpressão). `cpf` vazio = sem CPF.
 */
export const emitNfce = (orderId: string, cpf: string) => post<Nfce>("pdv/nfce", { pedido: orderId, cpf });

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

/** Promoção "Leve junto" aplicada aos itens do carrinho (oriente/leve_junto.py). */
export type LeveJunto = {
	/** Valor em R$ ("0.00" = nenhuma promoção vale para estes itens). */
	desconto: string;
	nome?: string;
	/** Texto para o cliente: "Leve junto: <nome>". */
	descricao?: string;
	percentual?: string;
	/** Itens que ganharam o desconto (ID da variante). */
	itens?: { variante: string; quantidade: number; desconto: string }[];
};

export const fetchLeveJunto = (channelSlug: string, lines: { variantId: string; quantity: number }[]) =>
	post<LeveJunto>("pdv/leve-junto", {
		canal: channelSlug,
		linhas: lines.map((l) => ({ variante: l.variantId, quantidade: l.quantity })),
	});

export const fetchPaymentMethods = () =>
	get<{ formas: PaymentMethod[] }>("pdv/pagamentos").then((d) => d.formas);

/** Código de barras EAN-13 (leitor) -> SKU da variante. `null` se não existir. */
export const findSkuByBarcode = (code: string) =>
	get<{ sku: string }>(`pdv/codigo-barras?codigo=${encodeURIComponent(code)}`)
		.then((d) => d.sku)
		.catch(() => null);

/** Atacado: lista no canal Atacado os produtos novos dos outros canais (oriente/atacado.py). */
export const syncWholesaleProducts = () =>
	post<{ produtos: number; variantes: number }>("atacado/sincronizar", {});

/** Atacado: grava o frete combinado (R$) no pedido rascunho (oriente/pos.py). */
export const setWholesaleShipping = (draftOrderId: string, value: number) =>
	post<{ frete: string }>("atacado/frete", { pedido: draftOrderId, valor: value.toFixed(2) });
