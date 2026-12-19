import { CountryCode, type AddressInput } from "@/gql/graphql";

/**
 * Endereço da loja física usado como endereço de cobrança/entrega da venda de
 * balcão (o Saleor exige os dois para finalizar o pedido). Ajuste para o
 * endereço real de cada loja.
 */
const CURITIBA: Omit<AddressInput, "firstName" | "lastName"> = {
	streetAddress1: "Travessa Oliveira Bello, 70",
	streetAddress2: "Centro",
	city: "Curitiba",
	countryArea: "PR",
	postalCode: "80020-030",
	country: CountryCode.Br,
};

/** Chave = slug do canal da loja (Dashboard › Configurações › Canais). */
export const STORE_ADDRESSES: Record<string, Omit<AddressInput, "firstName" | "lastName">> = {
	"loja-curitiba": CURITIBA,
	"loja-sao-paulo": {
		streetAddress1: "Rua Barão de Ladário, 226",
		streetAddress2: "Loja BTC16",
		city: "São Paulo",
		countryArea: "SP",
		postalCode: "03010-000",
		country: CountryCode.Br,
	},
};

const FALLBACK_ADDRESS: Omit<AddressInput, "firstName" | "lastName"> = {
	streetAddress1: "Loja física",
	city: "Curitiba",
	countryArea: "PR",
	postalCode: "80020-030",
	country: CountryCode.Br,
};

export const storeAddress = (channelSlug: string) => STORE_ADDRESSES[channelSlug] ?? FALLBACK_ADDRESS;

/** Canal da loja virtual: não aparece como opção de caixa. */
export const ECOMMERCE_CHANNEL = "default-channel";

/** Canal de atacado: só no PDV de atacado (/atacado), nunca no caixa do varejo. */
export const ATACADO_CHANNEL = "atacado";

/** Nome do método de entrega criado para os PDVs (backoffice/oriente/channels.py). */
export const PICKUP_METHOD_NAME = "Retirada na loja";

/** Formas de pagamento: configuradas no Dashboard (Pedidos › Formas de pagamento). */
export type PaymentType = "pix" | "dinheiro" | "credito" | "debito" | "outro";

export type PaymentMethod = {
	codigo: string;
	nome: string;
	tipo: PaymentType;
	parcelas_max: number;
	parcela_minima: string;
};

export type PaymentChoice = { method: PaymentMethod; installments: number };

/** Parcelas possíveis para o valor: 1 (à vista) até o máximo, respeitando a parcela mínima. */
export function installmentOptions(total: number, method: PaymentMethod): number[] {
	if (method.tipo !== "credito") return [1];
	const minimum = Number(method.parcela_minima) || 0;
	const options = [1];
	for (let n = 2; n <= Math.max(method.parcelas_max, 1); n++) {
		if (minimum <= 0 || total / n >= minimum) options.push(n);
	}
	return options;
}

export function paymentLabel({ method, installments }: PaymentChoice): string {
	if (method.tipo !== "credito") return method.nome;
	return installments > 1 ? `${method.nome} ${installments}x` : `${method.nome} à vista`;
}

/**
 * Uma parte do pagamento (a venda pode ser paga com várias formas).
 * `amount` é o valor abatido da venda; em dinheiro, `received` é o que o
 * cliente entregou (o que passar de `amount` é troco).
 */
export type PaymentPart = PaymentChoice & {
	amount: number;
	received: number | null;
	/** Cartão: cobrado no TEF (app Windows) ou na maquininha avulsa (digitado pelo caixa). */
	cartao?: CardProof | null;
};

/** NSU e código de autorização do comprovante do cartão. */
export type CardProof = {
	nsu: string;
	autorizacao: string;
	/** tef = pinpad do caixa (app Windows); sem valor = maquininha avulsa. */
	captura?: "tef";
	bandeira?: string;
	nsuSitef?: string;
	/** Comprovantes do TEF (texto pronto para a bobina). */
	viaCliente?: string;
	viaLoja?: string;
};

/** Crédito e débito são passados na maquininha e pedem NSU + autorização. */
export const isCardPayment = (method: PaymentMethod) => method.tipo === "credito" || method.tipo === "debito";

/** "NSU 123456 · Aut. A1B2C3" (vazio sem comprovante). */
export const cardProofLabel = (cartao?: CardProof | null) =>
	cartao
		? `${cartao.captura === "tef" ? "TEF · " : ""}${cartao.bandeira ? `${cartao.bandeira} · ` : ""}NSU ${
				cartao.nsu
		  } · Aut. ${cartao.autorizacao}`
		: "";

/** NSU: só dígitos (até 12). Autorização: letras e números (até 12). */
export const normalizeNsu = (v: string) => v.replace(/\D/g, "").slice(0, 12);
export const normalizeAuthCode = (v: string) =>
	v
		.toUpperCase()
		.replace(/[^0-9A-Z]/g, "")
		.slice(0, 12);

/** Rótulo do conjunto: "PIX" ou "Dinheiro + Cartão de crédito 2x". */
export const paymentsLabel = (parts: PaymentPart[]) => parts.map(paymentLabel).join(" + ");

/** Dinheiro entregue e troco, somando as partes em dinheiro (null se não houver). */
export function cashSummary(parts: PaymentPart[]): { received: number; change: number } | null {
	const cash = parts.filter((p) => p.method.tipo === "dinheiro");
	if (cash.length === 0) return null;
	const received = cash.reduce((sum, p) => sum + (p.received ?? p.amount), 0);
	const applied = cash.reduce((sum, p) => sum + p.amount, 0);
	return { received: Math.round(received * 100) / 100, change: Math.round((received - applied) * 100) / 100 };
}

export const REQUIRED_PERMISSIONS = ["MANAGE_ORDERS", "MANAGE_USERS"] as const;
