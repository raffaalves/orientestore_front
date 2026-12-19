import { type Client } from "urql";
import { assertNoErrors, mutate } from "./api";
import {
	PICKUP_METHOD_NAME,
	cashSummary,
	paymentLabel,
	paymentsLabel,
	storeAddress,
	type PaymentPart,
} from "./config";
import { round2 } from "./format";
import {
	DiscountValueTypeEnum,
	PosDraftOrderCompleteDocument,
	PosDraftOrderCreateDocument,
	PosDraftOrderDeleteDocument,
	PosDraftOrderUpdateDocument,
	PosOrderDiscountAddDocument,
	PosOrderFulfillDocument,
	PosOrderMarkAsPaidDocument,
	type PosCustomerFragment,
	type MetadataInput,
} from "@/gql/graphql";

export type CartLine = {
	variantId: string;
	productName: string;
	variantName: string;
	sku: string | null;
	unitPrice: number;
	/** Preço de tabela, quando o item está em promoção no canal (senão null). */
	listPrice: number | null;
	quantity: number;
	/** null = sem controle de estoque informado pela API */
	maxQuantity: number | null;
	thumbnail: string | null;
};

export type SaleInput = {
	channelId: string;
	channelSlug: string;
	customer: PosCustomerFragment | null;
	lines: CartLine[];
	/** Desconto manual do caixa (R$). */
	discount: number;
	/** Quem autorizou o desconto manual com a senha PDV (gerente/administrador). */
	discountApprovedBy?: { email: string; nome: string } | null;
	/** Cashback do cliente usado nesta venda (R$), aplicado como desconto. */
	cashback: number;
	/** Promoção "Leve junto" (R$), calculada pelo backend para estes itens. */
	leveJunto?: { name: string; value: number } | null;
	/** E-mail do vendedor que recebe a venda. */
	sellerEmail: string | null;
	/** Formas de pagamento usadas (uma ou mais); a soma de `amount` é o total. */
	payments: PaymentPart[];
	expectedTotal: number;
	onStep?: (step: string) => void;
};

export type SaleResult = {
	/** ID (GraphQL) do pedido, para emitir a NFC-e. */
	orderId: string;
	number: string;
	total: number;
	change: number | null;
	warnings: string[];
};

export async function finalizeSale(client: Client, input: SaleInput): Promise<SaleResult> {
	const { customer, channelSlug, payments, expectedTotal, onStep } = input;
	if (payments.length === 0) throw new Error("Informe a forma de pagamento.");
	const paid = round2(payments.reduce((sum, p) => sum + p.amount, 0));
	if (Math.abs(paid - expectedTotal) > 0.009) {
		throw new Error(
			`Os pagamentos somam R$ ${paid.toFixed(2)}, mas o total é R$ ${expectedTotal.toFixed(2)}.`,
		);
	}
	const label = paymentsLabel(payments);
	const cash = cashSummary(payments);
	const address = {
		...storeAddress(channelSlug),
		firstName: customer?.firstName || "Consumidor",
		lastName: customer?.lastName || "Final",
		skipValidation: true,
	};

	const metadata: MetadataInput[] = [{ key: "origem", value: "pdv" }];
	if (payments.length === 1) {
		const [only] = payments;
		metadata.push(
			{ key: "forma_pagamento", value: only.method.codigo },
			{ key: "forma_pagamento_tipo", value: only.method.tipo },
			{ key: "forma_pagamento_nome", value: label },
		);
		if (only.method.tipo === "credito") {
			metadata.push({ key: "parcelas", value: String(only.installments) });
		}
		if (only.cartao) {
			metadata.push(
				{ key: "cartao_nsu", value: only.cartao.nsu },
				{ key: "cartao_autorizacao", value: only.cartao.autorizacao },
				{ key: "cartao_captura", value: only.cartao.captura === "tef" ? "tef" : "maquininha_avulsa" },
				...(only.cartao.bandeira ? [{ key: "cartao_bandeira", value: only.cartao.bandeira }] : []),
				...(only.cartao.nsuSitef ? [{ key: "cartao_nsu_sitef", value: only.cartao.nsuSitef }] : []),
				...(only.cartao.viaLoja ? [{ key: "cartao_comprovante_loja", value: only.cartao.viaLoja }] : []),
			);
		}
	} else {
		// Pagamento dividido: o detalhe de cada forma vai em "pagamentos" (JSON),
		// lido pelos relatórios, pelo widget do pedido e pela NFC-e.
		metadata.push(
			{ key: "forma_pagamento", value: "multiplo" },
			{ key: "forma_pagamento_tipo", value: "multiplo" },
			{ key: "forma_pagamento_nome", value: label },
			{
				key: "pagamentos",
				value: JSON.stringify(
					payments.map((p) => ({
						codigo: p.method.codigo,
						tipo: p.method.tipo,
						nome: paymentLabel(p),
						valor: p.amount.toFixed(2),
						...(p.method.tipo === "credito" ? { parcelas: p.installments } : {}),
						...(p.cartao
							? {
									nsu: p.cartao.nsu,
									autorizacao: p.cartao.autorizacao,
									captura: p.cartao.captura === "tef" ? "tef" : "maquininha_avulsa",
									...(p.cartao.bandeira ? { bandeira: p.cartao.bandeira } : {}),
									...(p.cartao.nsuSitef ? { nsu_sitef: p.cartao.nsuSitef } : {}),
									...(p.cartao.viaLoja ? { comprovante_loja: p.cartao.viaLoja } : {}),
							  }
							: {}),
					})),
				),
			},
		);
	}
	if (input.sellerEmail) metadata.push({ key: "vendedor", value: input.sellerEmail });
	if (input.discount > 0 && input.discountApprovedBy) {
		metadata.push(
			{ key: "desconto_autorizado_por", value: input.discountApprovedBy.email },
			{ key: "desconto_autorizado_por_nome", value: input.discountApprovedBy.nome },
		);
	}
	if (input.cashback > 0) metadata.push({ key: "cashback_resgate", value: input.cashback.toFixed(2) });
	const leveJunto = input.leveJunto && input.leveJunto.value > 0 ? input.leveJunto : null;
	if (leveJunto) {
		metadata.push(
			{ key: "leve_junto", value: leveJunto.name },
			{ key: "leve_junto_valor", value: leveJunto.value.toFixed(2) },
		);
	}
	if (cash) {
		metadata.push(
			{ key: "valor_recebido", value: cash.received.toFixed(2) },
			{ key: "troco", value: cash.change.toFixed(2) },
		);
	}

	onStep?.("Criando pedido…");
	const created = await mutate(client, PosDraftOrderCreateDocument, {
		input: {
			channelId: input.channelId,
			user: customer?.id,
			lines: input.lines.map((line) => ({ variantId: line.variantId, quantity: line.quantity })),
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
			if (!pickup) {
				throw new Error(
					`Nenhum método de entrega "${PICKUP_METHOD_NAME}" disponível neste caixa. Rode o migrate do backend.`,
				);
			}
			const updated = await mutate(client, PosDraftOrderUpdateDocument, {
				id: draft.id,
				input: { shippingMethod: pickup.id },
			});
			assertNoErrors(updated.draftOrderUpdate?.errors, "Erro ao definir a retirada na loja");
		}

		// O Saleor aceita um único desconto manual por pedido: promoção "Leve
		// junto", desconto do caixa e cashback vão juntos; o backend debita o
		// cashback ao finalizar.
		const totalDiscount = round2((leveJunto?.value ?? 0) + input.discount + input.cashback);
		if (totalDiscount > 0) {
			onStep?.("Aplicando desconto…");
			const reason = [
				leveJunto && `${leveJunto.name}: R$ ${leveJunto.value.toFixed(2)}`,
				input.discount > 0 &&
					`Desconto no caixa: R$ ${input.discount.toFixed(2)}${
						input.discountApprovedBy ? ` (autorizado por ${input.discountApprovedBy.nome})` : ""
					}`,
				input.cashback > 0 && `Cashback: R$ ${input.cashback.toFixed(2)}`,
			]
				.filter(Boolean)
				.join(" + ");
			const discounted = await mutate(client, PosOrderDiscountAddDocument, {
				orderId: draft.id,
				input: { valueType: DiscountValueTypeEnum.Fixed, value: totalDiscount, reason },
			});
			assertNoErrors(discounted.orderDiscountAdd?.errors, "Erro ao aplicar o desconto");
		}

		onStep?.("Finalizando pedido…");
		const result = await mutate(client, PosDraftOrderCompleteDocument, { id: draft.id });
		assertNoErrors(result.draftOrderComplete?.errors, "Não foi possível finalizar a venda");
		completed = result.draftOrderComplete?.order;
		if (!completed) throw new Error("Não foi possível finalizar a venda.");
	} catch (error) {
		// Não deixa pedido rascunho órfão para trás.
		await mutate(client, PosDraftOrderDeleteDocument, { id: draft.id }).catch(() => undefined);
		throw error;
	}

	const total = completed.total.gross.amount;
	const warnings: string[] = [];

	onStep?.("Registrando pagamento…");
	try {
		const paid = await mutate(client, PosOrderMarkAsPaidDocument, {
			id: completed.id,
			transactionReference: `PDV - ${label}`,
		});
		assertNoErrors(paid.orderMarkAsPaid?.errors, "Pagamento não registrado");
	} catch (error) {
		warnings.push(
			`Venda #${completed.number} criada, mas o pagamento não foi registrado: ${
				(error as Error).message
			}. Marque como pago no Dashboard.`,
		);
	}

	// Loja física: o cliente leva o produto na hora, então já dá baixa no estoque.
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

	return {
		orderId: completed.id,
		number: completed.number,
		total,
		change: cash ? cash.change : null,
		warnings,
	};
}
