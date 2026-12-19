/**
 * Comprovante de venda (não fiscal) impresso ao fim da venda.
 *
 * - No app Windows (desktop/), a impressão vai direto para a impressora
 *   térmica configurada, sem janela de impressão (ver desktop/src/printing.js).
 * - No navegador, abre a impressão do sistema com o layout de bobina.
 *
 * Quando a NFC-e for integrada, este comprovante dá lugar ao DANFE NFC-e
 * (mesmo caminho de impressão, com chave de acesso e QR Code).
 */
import { cardProofLabel, cashSummary, paymentLabel, paymentsLabel, type PaymentPart } from "./config";
import { formatCpf, round2 } from "./format";
import { type CartLine, type SaleResult } from "./sale";

export type Receipt = {
	store: { name: string; address: string[] };
	orderNumber: string;
	/** ISO 8601 */
	date: string;
	operator: string;
	seller: string | null;
	customer: { name: string; cpf: string | null } | null;
	lines: {
		name: string;
		sku: string | null;
		quantity: number;
		unitPrice: number;
		listPrice: number | null;
		total: number;
	}[];
	/** Economia das promoções do canal (já incluída nos valores dos itens). */
	promoSavings: number;
	subtotal: number;
	/**
	 * Descontos do pedido sem o cashback: "Leve junto" + desconto do caixa.
	 * O app desktop (impressão ESC/POS) só conhece este campo.
	 */
	discount: number;
	/** Promoção "Leve junto" (parte de `discount`). */
	leveJunto: { name: string; value: number } | null;
	/** Quem autorizou o desconto manual (senha PDV). */
	discountApprovedBy: string | null;
	cashback: number;
	total: number;
	/** Resumo (rótulo único): mantido para apps desktop anteriores ao pagamento dividido. */
	payment: { label: string; installments: number; installmentValue: number | null };
	/** Cada forma usada na venda, com o valor pago nela. */
	payments: {
		label: string;
		amount: number;
		installments: number;
		installmentValue: number | null;
		/** Cartão: "NSU 123456 · Aut. A1B2C3" (vazio nas outras formas). */
		cardProof?: string;
	}[];
	cashReceived: number | null;
	change: number | null;
	cashbackEarned: { value: number; days: number | null } | null;
	/** Abre a gaveta de dinheiro (vendas em dinheiro). */
	openDrawer: boolean;
	/** Via do cliente de cada cartão cobrado no TEF (texto pronto da CliSiTef). */
	tefVias?: string[];
};

export function buildReceipt(args: {
	storeName: string;
	storeAddress: string[];
	result: SaleResult;
	lines: CartLine[];
	/** Desconto manual do caixa. */
	discount: number;
	discountApprovedBy?: string | null;
	leveJunto?: { name: string; value: number } | null;
	cashback: number;
	payments: PaymentPart[];
	operator: string;
	seller: string | null;
	customer: { name: string; cpf: string | null } | null;
	cashbackEarned: number;
	cashbackDays: number | null;
}): Receipt {
	const lines = args.lines.map((l) => ({
		name: [l.productName, l.variantName].filter(Boolean).join(" · "),
		sku: l.sku,
		quantity: l.quantity,
		unitPrice: l.unitPrice,
		listPrice: l.listPrice ?? null,
		total: round2(l.unitPrice * l.quantity),
	}));
	const promoSavings = round2(
		lines.reduce((sum, l) => sum + (l.listPrice != null ? (l.listPrice - l.unitPrice) * l.quantity : 0), 0),
	);
	const payments = args.payments.map((p) => {
		const installments = p.method.tipo === "credito" ? p.installments : 1;
		return {
			label: paymentLabel(p),
			amount: p.amount,
			installments,
			installmentValue: installments > 1 ? round2(p.amount / installments) : null,
			cardProof: cardProofLabel(p.cartao),
		};
	});
	const single = payments.length === 1 ? payments[0] : null;
	const cash = cashSummary(args.payments);
	const leveJunto = args.leveJunto && args.leveJunto.value > 0 ? args.leveJunto : null;
	return {
		store: { name: args.storeName, address: args.storeAddress },
		orderNumber: args.result.number,
		date: new Date().toISOString(),
		operator: args.operator,
		seller: args.seller,
		customer: args.customer
			? { name: args.customer.name, cpf: args.customer.cpf ? formatCpf(args.customer.cpf) : null }
			: null,
		lines,
		promoSavings,
		subtotal: round2(lines.reduce((sum, l) => sum + l.total, 0)),
		discount: round2(args.discount + (leveJunto?.value ?? 0)),
		leveJunto,
		discountApprovedBy: args.discountApprovedBy ?? null,
		cashback: args.cashback,
		total: args.result.total,
		payment: {
			label: paymentsLabel(args.payments),
			installments: single?.installments ?? 1,
			installmentValue: single?.installmentValue ?? null,
		},
		payments,
		cashReceived: cash?.received ?? null,
		change: args.result.change,
		cashbackEarned: args.cashbackEarned > 0 ? { value: args.cashbackEarned, days: args.cashbackDays } : null,
		openDrawer: cash != null,
		tefVias: args.payments.map((p) => p.cartao?.viaCliente?.trim()).filter((v): v is string => !!v),
	};
}

// --- Layout HTML (impressora pelo driver do Windows / navegador) ------------

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s: string) =>
	s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Logo preta (impressão térmica): endereço absoluto, o HTML é impresso fora da página. */
const logoUrl = () =>
	typeof window !== "undefined" ? `${window.location.origin}/brand/oriente-horizontal-black.png` : "";

export function receiptHtml(r: Receipt, paperWidthMm: 58 | 80 = 80): string {
	const when = new Date(r.date).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
	const row = (label: string, value: string, strong = false) =>
		`<div class="row${strong ? " strong" : ""}"><span>${esc(label)}</span><span>${esc(value)}</span></div>`;
	const items = r.lines
		.map(
			(l) =>
				`<tr><td class="name">${esc(l.name)}${
					l.quantity > 1 || l.sku || l.listPrice != null
						? `<div class="muted">${[
								l.sku && esc(l.sku),
								l.quantity > 1 && `${brl(l.unitPrice)} cada`,
								l.listPrice != null && `promoção (de ${brl(l.listPrice)})`,
						  ]
								.filter(Boolean)
								.join(" · ")}</div>`
						: ""
				}</td><td class="qty">${l.quantity}</td><td class="val">${brl(l.total)}</td></tr>`,
		)
		.join("");
	const totalDiscount = round2(r.discount + r.cashback);
	// Comprovantes antigos (sem leveJunto) mostram o desconto inteiro como do caixa.
	const leveJunto = r.leveJunto ?? null;
	const cashierDiscount = round2(r.discount - (leveJunto?.value ?? 0));
	const itemCount = r.lines.reduce((sum, l) => sum + l.quantity, 0);
	const contentWidth = paperWidthMm === 58 ? 48 : 72;
	return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Venda #${esc(
		r.orderNumber,
	)}</title>
<style>
	@page { margin: 0; }
	* { box-sizing: border-box; }
	/* Largura = área imprimível do driver (não fixa), com 0,7 cm de margem à direita. */
	body { margin: 0; padding: 3mm 7mm 3mm ${
		(paperWidthMm - contentWidth) / 2
	}mm; width: auto; max-width: ${paperWidthMm}mm; color: #000; background: #fff;
		font: 11px/1.35 "Segoe UI", Arial, sans-serif; }
	.center { text-align: center; }
	.brand { font-size: 18px; font-weight: 700; letter-spacing: 5px; }
	.logo { display: block; width: 70%; max-width: 52mm; margin: 0 auto 4px; }
	.muted { font-size: 10px; }
	hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
	.row { display: flex; justify-content: space-between; gap: 8px; }
	.row span:last-child { white-space: nowrap; }
	.strong { font-weight: 700; font-size: 13px; }
	table { width: 100%; border-collapse: collapse; }
	th { font-size: 10px; font-weight: 700; text-align: left; padding: 0 0 3px; border-bottom: 1px solid #000; }
	td { padding: 3px 0; vertical-align: top; }
	.qty { width: 9mm; text-align: center; }
	.val { width: 19mm; text-align: right; white-space: nowrap; }
	th.qty, th.val { text-align: inherit; }
	th.qty { text-align: center; } th.val { text-align: right; }
	.name .muted { margin-top: 1px; }
	.info b { font-weight: 700; }
	.title { font-weight: 700; margin: 2px 0; }
	pre.tef { font: 10px/1.3 "Consolas", "Courier New", monospace; white-space: pre-wrap; margin: 0; }
</style></head><body>
	<div class="center">
		${logoUrl() ? `<img class="logo" src="${logoUrl()}" alt="ORIENTE">` : `<div class="brand">ORIENTE</div>`}
		<div class="title">${esc(r.store.name)}</div>
		${r.store.address.map((a) => `<div class="muted">${esc(a)}</div>`).join("")}
	</div>
	<hr>
	<div class="center title">COMPROVANTE DE VENDA</div>
	${row(`Pedido #${r.orderNumber}`, when)}
	<div class="info">Vendedor: <b>${esc(r.seller || r.operator)}</b></div>
	<div class="info">Cliente: <b>${r.customer ? esc(r.customer.name) : "Consumidor não identificado"}</b>${
		r.customer?.cpf ? ` <span class="muted">CPF ${esc(r.customer.cpf)}</span>` : ""
	}</div>
	<hr>
	<table>
		<thead><tr><th>Item</th><th class="qty">Qtd</th><th class="val">Valor</th></tr></thead>
		<tbody>${items}</tbody>
	</table>
	<hr>
	${row(`Valor total (${itemCount} ${itemCount === 1 ? "item" : "itens"})`, brl(r.subtotal))}
	${r.promoSavings > 0 ? row("Economia com promoções", brl(r.promoSavings)) : ""}
	${leveJunto ? row(leveJunto.name, `- ${brl(leveJunto.value)}`) : ""}
		${
			cashierDiscount > 0
				? row(
						r.discountApprovedBy ? `Desconto (aut. ${r.discountApprovedBy})` : "Desconto",
						`- ${brl(cashierDiscount)}`,
				  )
				: ""
		}
	${r.cashback > 0 ? row("Cashback usado", `- ${brl(r.cashback)}`) : ""}
	${totalDiscount === 0 ? row("Desconto", brl(0)) : ""}
	${row("Valor com desconto", brl(r.total))}
	<hr>
	${row("TOTAL PAGO", brl(r.total), true)}
	${
		r.payments.length === 1
			? row("Forma de pagamento", r.payments[0].label) +
			  (r.payments[0].installmentValue
					? row("Parcelas", `${r.payments[0].installments}x de ${brl(r.payments[0].installmentValue)}`)
					: "") +
			  (r.payments[0].cardProof ? `<div class="muted">${esc(r.payments[0].cardProof)}</div>` : "")
			: `<div class="info">Formas de pagamento:</div>${r.payments
					.map(
						(p) =>
							row(`  ${p.label}`, brl(p.amount)) +
							(p.installmentValue
								? `<div class="muted">&nbsp;&nbsp;${p.installments}x de ${brl(p.installmentValue)}</div>`
								: "") +
							(p.cardProof ? `<div class="muted">&nbsp;&nbsp;${esc(p.cardProof)}</div>` : ""),
					)
					.join("")}`
	}
	${r.cashReceived != null ? row("Valor recebido", brl(r.cashReceived)) : ""}
	${r.change != null ? row("Troco", brl(r.change)) : ""}
	${
		r.cashbackEarned
			? `<hr><div class="center">Você ganhou ${brl(r.cashbackEarned.value)} de cashback${
					r.cashbackEarned.days ? `, válido por ${r.cashbackEarned.days} dias` : ""
			  }.</div>`
			: ""
	}
	<hr>
	<div class="center title">NÃO É DOCUMENTO FISCAL</div>
	<div class="center muted">Obrigado pela preferência!</div>
	${(r.tefVias ?? []).map((v) => `<hr><pre class="tef">${esc(v)}</pre>`).join("")}
</body></html>`;
}
