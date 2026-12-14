import { type Client } from "urql";
import { assertNoErrors, mutate } from "@/pos/api";
import { PICKUP_METHOD_NAME, paymentLabel, storeAddress, type PaymentChoice } from "@/pos/config";
import { round2 } from "@/pos/format";
import { setWholesaleShipping } from "@/pos/oriente";
import {
	PosDraftOrderCompleteDocument,
	PosDraftOrderCreateDocument,
	PosDraftOrderDeleteDocument,
	PosDraftOrderUpdateDocument,
	PosOrderFulfillDocument,
	PosOrderMarkAsPaidDocument,
	type MetadataInput,
	type PosCustomerFragment,
} from "@/gql/graphql";

export type WholesaleLine = {
	variantId: string;
	productName: string;
	variantName: string;
	sku: string | null;
	category: string | null;
	/** Preço da loja (varejo), só referência. */
	storePrice: number;
	/** Preço combinado no atacado (vai como preço do item no pedido). */
	unitPrice: number;
	quantity: number;
	/** null = sem controle de estoque informado pela API */
	maxQuantity: number | null;
	thumbnail: string | null;
};

/**
 * Entrega: "agora" = cliente leva na hora (baixa o estoque já);
 * "futura" = fica reservado até a entrega, com data prevista ou retirada em mãos.
 */
export type Delivery = { kind: "agora" } | { kind: "futura"; date: string | null };

export type WholesaleSaleInput = {
	channelId: string;
	channelSlug: string;
	customer: PosCustomerFragment | null;
	lines: WholesaleLine[];
	sellerEmail: string | null;
	/** Frete combinado fora do sistema (R$); 0 = sem frete. */
	shipping: number;
	delivery: Delivery;
	notes: string;
	payment: PaymentChoice;
	expectedTotal: number;
	onStep?: (step: string) => void;
};

export type WholesaleSaleResult = { orderId: string; number: string; total: number; warnings: string[] };

export const deliveryLabel = (d: Delivery) =>
	d.kind === "agora"
		? "Entregue na hora"
		: d.date
		? `Entrega prevista em ${d.date.split("-").reverse().join("/")}`
		: "Retirada em mãos";

export async function finalizeWholesale(
	client: Client,
	input: WholesaleSaleInput,
): Promise<WholesaleSaleResult> {
	const { customer, payment, delivery, onStep } = input;
	if (!customer) throw new Error("Selecione o cliente: no atacado o cliente é obrigatório.");
	const label = paymentLabel(payment);
	const address = {
		...storeAddress(input.channelSlug),
		firstName: customer?.firstName || "Cliente",
		lastName: customer?.lastName || "Atacado",
		skipValidation: true,
	};

	const metadata: MetadataInput[] = [
		{ key: "origem", value: "atacado" },
		{ key: "forma_pagamento", value: payment.method.codigo },
		{ key: "forma_pagamento_tipo", value: payment.method.tipo },
		{ key: "forma_pagamento_nome", value: label },
		{ key: "entrega", value: delivery.kind === "agora" ? "imediata" : "futura" },
		{ key: "entrega_descricao", value: deliveryLabel(delivery) },
	];
	if (delivery.kind === "futura") {
		metadata.push(
			delivery.date
				? { key: "previsao_entrega", value: delivery.date }
				: { key: "retirada_em_maos", value: "sim" },
		);
	}
	if (input.shipping > 0) metadata.push({ key: "frete_combinado", value: input.shipping.toFixed(2) });
	if (input.sellerEmail) metadata.push({ key: "vendedor", value: input.sellerEmail });
	if (payment.method.tipo === "credito")
		metadata.push({ key: "parcelas", value: String(payment.installments) });
	if (input.notes.trim()) metadata.push({ key: "observacoes", value: input.notes.trim().slice(0, 1000) });

	onStep?.("Criando pedido…");
	const created = await mutate(client, PosDraftOrderCreateDocument, {
		input: {
			channelId: input.channelId,
			user: customer?.id,
			// Preço combinado do atacado em cada item (substitui o preço do canal).
			lines: input.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity, price: l.unitPrice })),
			billingAddress: address,
			shippingAddress: address,
			metadata,
		},
	});
	assertNoErrors(created.draftOrderCreate?.errors, "Não foi possível criar o pedido");
	const draft = created.draftOrderCreate?.order;
	if (!draft) throw new Error("Não foi possível criar o pedido.");

	let completed;
	try {
		if (draft.isShippingRequired) {
			const methods = (draft.shippingMethods ?? []).filter((m) => m.active);
			const pickup =
				methods.find((m) => m.name === PICKUP_METHOD_NAME) ?? methods.find((m) => m.price.amount === 0);
			if (!pickup) throw new Error(`Nenhum método de entrega "${PICKUP_METHOD_NAME}" disponível nesta loja.`);
			const updated = await mutate(client, PosDraftOrderUpdateDocument, {
				id: draft.id,
				input: { shippingMethod: pickup.id },
			});
			assertNoErrors(updated.draftOrderUpdate?.errors, "Erro ao definir a entrega");
		} else if (input.shipping > 0) {
			throw new Error("Estes produtos não exigem entrega no cadastro; não dá para lançar frete.");
		}

		if (input.shipping > 0) {
			onStep?.("Lançando o frete…");
			await setWholesaleShipping(draft.id, input.shipping);
		}

		onStep?.("Finalizando pedido…");
		const result = await mutate(client, PosDraftOrderCompleteDocument, { id: draft.id });
		assertNoErrors(result.draftOrderComplete?.errors, "Não foi possível finalizar a venda");
		completed = result.draftOrderComplete?.order;
		if (!completed) throw new Error("Não foi possível finalizar a venda.");
	} catch (error) {
		await mutate(client, PosDraftOrderDeleteDocument, { id: draft.id }).catch(() => undefined);
		throw error;
	}

	const total = completed.total.gross.amount;
	const warnings: string[] = [];
	if (Math.abs(round2(total - input.expectedTotal)) >= 0.01) {
		warnings.push(
			`Total do pedido (R$ ${total.toFixed(
				2,
			)}) diferente do calculado na tela (R$ ${input.expectedTotal.toFixed(2)}). Confira o pedido #${
				completed.number
			} no Dashboard.`,
		);
	}

	onStep?.("Registrando pagamento…");
	try {
		const paid = await mutate(client, PosOrderMarkAsPaidDocument, {
			id: completed.id,
			transactionReference: `Atacado - ${label}`,
		});
		assertNoErrors(paid.orderMarkAsPaid?.errors, "Pagamento não registrado");
	} catch (error) {
		warnings.push(
			`Venda #${completed.number} criada, mas o pagamento não foi registrado: ${
				(error as Error).message
			}. Marque como pago no Dashboard.`,
		);
	}

	// Entregue na hora: baixa o estoque já. Venda futura: fica reservado e o
	// pedido aparece como "não atendido" até a entrega (Dashboard / Expedição).
	if (delivery.kind === "agora") {
		onStep?.("Baixando estoque…");
		const fulfillLines = completed.lines
			.filter((line) => line.quantityToFulfill > 0)
			.map((line) => ({
				orderLineId: line.id,
				stocks: (line.allocations ?? [])
					.filter((a) => a.quantity > 0)
					.map((a) => ({ warehouse: a.warehouse.id, quantity: a.quantity })),
			}))
			.filter((line) => line.stocks.length > 0);
		if (fulfillLines.length > 0) {
			try {
				const fulfilled = await mutate(client, PosOrderFulfillDocument, {
					order: completed.id,
					input: { lines: fulfillLines, notifyCustomer: false },
				});
				assertNoErrors(fulfilled.orderFulfill?.errors, "Baixa de estoque não realizada");
			} catch (error) {
				warnings.push(`${(error as Error).message}. Faça o atendimento do pedido no Dashboard.`);
			}
		}
	}

	return { orderId: completed.id, number: completed.number, total, warnings };
}
