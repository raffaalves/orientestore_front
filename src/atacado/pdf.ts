/**
 * Pedido de venda do atacado em PDF (A4), gerado ao fim da venda para enviar
 * ou imprimir para o cliente. Mesmo conteúdo do comprovante do PDV, em folha.
 * Não é documento fiscal.
 */
import { formatMoney } from "@/pos/format";

export type WholesalePdf = {
	store: { name: string; address: string[] };
	orderNumber: string;
	/** ISO 8601 */
	date: string;
	seller: string;
	customer: { name: string; document: string; phone: string; email: string };
	lines: { name: string; sku: string | null; quantity: number; unitPrice: number; total: number }[];
	subtotal: number;
	shipping: number;
	total: number;
	payment: { label: string; installments: number; installmentValue: number | null };
	delivery: string;
	notes: string;
};

// Fonte padrão do PDF (Helvetica) não tem espaço fino/sem quebra do Intl.
const brl = (v: number) => formatMoney(v).replace(/\s/g, " ");

async function loadLogo(): Promise<string | null> {
	try {
		const blob = await (await fetch("/brand/oriente-horizontal-black.png")).blob();
		return await new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(reader.result as string);
			reader.onerror = reject;
			reader.readAsDataURL(blob);
		});
	} catch {
		return null;
	}
}

export async function buildWholesalePdf(p: WholesalePdf) {
	const [{ jsPDF }, { autoTable }, logo] = await Promise.all([
		import("jspdf"),
		import("jspdf-autotable"),
		loadLogo(),
	]);
	const doc = new jsPDF({ unit: "mm", format: "a4" });
	const W = doc.internal.pageSize.getWidth();
	const M = 15;
	const right = W - M;
	let y = M;

	// Cabeçalho: logo + loja à esquerda, pedido à direita.
	if (logo) doc.addImage(logo, "PNG", M, y, 55, (55 * 200) / 1385, undefined, "FAST");
	else
		doc
			.setFont("helvetica", "bold")
			.setFontSize(18)
			.text("ORIENTE", M, y + 6);
	doc
		.setFont("helvetica", "bold")
		.setFontSize(10)
		.text(p.store.name, M, y + 14);
	doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(90);
	p.store.address.forEach((a, i) => doc.text(a, M, y + 18.5 + i * 4));

	doc.setTextColor(0).setFont("helvetica", "bold").setFontSize(15);
	doc.text("PEDIDO DE VENDA", right, y + 4, { align: "right" });
	doc.setFontSize(12).text(`Nº ${p.orderNumber}`, right, y + 11, { align: "right" });
	doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(90);
	const when = new Date(p.date).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
	doc.text(when, right, y + 16, { align: "right" });
	doc.setTextColor(0);

	y += 20 + Math.max(p.store.address.length, 1) * 4;
	doc.setDrawColor(200).line(M, y, right, y);
	y += 6;

	// Cliente e vendedor.
	const label = (text: string, x: number, yy: number) =>
		doc.setFont("helvetica", "bold").setFontSize(8).setTextColor(110).text(text.toUpperCase(), x, yy);
	const value = (text: string, x: number, yy: number, bold = false) =>
		doc
			.setFont("helvetica", bold ? "bold" : "normal")
			.setFontSize(10)
			.setTextColor(0)
			.text(text, x, yy);

	const col2 = W / 2 + 10;
	label("Cliente", M, y);
	label("Vendedor", col2, y);
	value(p.customer.name, M, y + 5, true);
	value(p.seller, col2, y + 5);
	const contact = [p.customer.document, p.customer.phone, p.customer.email].filter(Boolean);
	contact.forEach((c, i) => {
		doc
			.setFont("helvetica", "normal")
			.setFontSize(9)
			.setTextColor(70)
			.text(c, M, y + 10 + i * 4.5);
	});
	label("Entrega", col2, y + 12);
	value(p.delivery, col2, y + 17);
	y += Math.max(20, 12 + contact.length * 4.5) + 4;

	// Itens.
	const itemCount = p.lines.reduce((s, l) => s + l.quantity, 0);
	autoTable(doc, {
		startY: y,
		margin: { left: M, right: M },
		head: [["Item", "Código", "Qtd", "Valor unit.", "Total"]],
		body: p.lines.map((l) => [l.name, l.sku ?? "", String(l.quantity), brl(l.unitPrice), brl(l.total)]),
		theme: "striped",
		styles: { font: "helvetica", fontSize: 9, cellPadding: 2, textColor: 20 },
		headStyles: { fillColor: [23, 23, 23], textColor: 255, fontStyle: "bold" },
		alternateRowStyles: { fillColor: [245, 245, 245] },
		columnStyles: {
			1: { cellWidth: 30, textColor: 90 },
			2: { cellWidth: 14, halign: "center" },
			3: { cellWidth: 28, halign: "right" },
			4: { cellWidth: 28, halign: "right" },
		},
		didParseCell: (data) => {
			if (data.section === "head" && data.column.index >= 2)
				data.cell.styles.halign = data.column.index === 2 ? "center" : "right";
		},
	});
	y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

	// Totais e pagamento (quebra página se não couber).
	const H = doc.internal.pageSize.getHeight();
	const blockHeight = 48 + (p.notes ? 20 : 0);
	if (y + blockHeight > H - 20) {
		doc.addPage();
		y = M;
	}
	const totalsX = W - M - 80;
	const row = (text: string, amount: string, bold = false) => {
		doc
			.setFont("helvetica", bold ? "bold" : "normal")
			.setFontSize(bold ? 12 : 10)
			.setTextColor(0);
		doc.text(text, totalsX, y);
		doc.text(amount, right, y, { align: "right" });
		y += bold ? 7 : 5.5;
	};
	const totalsTop = y;
	row(`Produtos (${itemCount} ${itemCount === 1 ? "item" : "itens"})`, brl(p.subtotal));
	row("Frete", p.shipping > 0 ? brl(p.shipping) : "Sem frete");
	doc.setDrawColor(0).line(totalsX, y - 2, right, y - 2);
	y += 3;
	row("TOTAL", brl(p.total), true);

	// Pagamento ao lado dos totais.
	let py = totalsTop;
	label("Pagamento", M, py);
	py += 5;
	value(p.payment.label, M, py);
	if (p.payment.installmentValue) {
		py += 5;
		doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(70);
		doc.text(`${p.payment.installments}x de ${brl(p.payment.installmentValue)}`, M, py);
	}
	y = Math.max(y, py) + 6;

	if (p.notes) {
		label("Observações", M, y);
		doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(0);
		const lines = doc.splitTextToSize(p.notes, W - 2 * M) as string[];
		doc.text(lines, M, y + 5);
		y += 5 + lines.length * 4.5;
	}

	// Rodapé em todas as páginas.
	const pages = doc.getNumberOfPages();
	for (let i = 1; i <= pages; i++) {
		doc.setPage(i);
		doc.setDrawColor(200).line(M, H - 15, right, H - 15);
		doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(120);
		doc.text("Não é documento fiscal. Obrigado pela preferência!", M, H - 10);
		if (pages > 1) doc.text(`Página ${i} de ${pages}`, right, H - 10, { align: "right" });
	}

	doc.setProperties({ title: `Pedido ${p.orderNumber} - Oriente Atacado` });
	return doc;
}

export const wholesalePdfName = (p: WholesalePdf) => `pedido-${p.orderNumber}-oriente.pdf`;

/** Gera e baixa o PDF do pedido. */
export async function downloadWholesalePdf(p: WholesalePdf) {
	const doc = await buildWholesalePdf(p);
	doc.save(wholesalePdfName(p));
}
