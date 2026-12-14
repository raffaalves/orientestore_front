/**
 * Impressão do comprovante.
 *
 * - App Windows (desktop/): `window.orienteDesktop` existe; o app imprime direto
 *   na impressora configurada (Ctrl+Shift+C abre as configurações do app).
 * - Navegador: abre a impressão do sistema com o layout de bobina, também
 *   automaticamente ao fim da venda. Para imprimir sem a janela de confirmação
 *   (direto na térmica padrão do Windows), abra o Chrome/Edge com
 *   --kiosk-printing.
 */
import { receiptHtml, type Receipt } from "./receipt";

export type DesktopBridge = {
	version: string;
	/** auto = impressão automática ao fim da venda (o app decide pela configuração). */
	/** kind "danfe": DANFE NFC-e pronto em HTML (sem `receipt`); o app imprime pelo driver. */
	printReceipt: (job: {
		receipt: Receipt | null;
		html: string;
		auto: boolean;
		kind?: "comprovante" | "danfe";
	}) => Promise<{ ok: boolean; error?: string; skipped?: boolean }>;
	getPrinterInfo: () => Promise<{
		configured: boolean;
		autoPrint: boolean;
		paperWidth: 58 | 80;
		label: string;
	}>;
	openSettings: () => void;
};

declare global {
	interface Window {
		orienteDesktop?: DesktopBridge;
	}
}

export const desktop = (): DesktopBridge | null =>
	typeof window !== "undefined" ? window.orienteDesktop ?? null : null;

export async function printReceipt(
	receipt: Receipt,
	auto = false,
): Promise<{ ok: boolean; error?: string; skipped?: boolean }> {
	const bridge = desktop();
	if (bridge) {
		const info = await bridge.getPrinterInfo().catch(() => null);
		const html = receiptHtml(receipt, info?.paperWidth ?? 80);
		return bridge.printReceipt({ receipt, html, auto });
	}
	return printInBrowser(receiptHtml(receipt));
}

/** DANFE NFC-e (HTML da Focus NFe). */
export async function printDanfe(
	html: string,
	auto = false,
): Promise<{ ok: boolean; error?: string; skipped?: boolean }> {
	const bridge = desktop();
	if (bridge) return bridge.printReceipt({ receipt: null, html, auto, kind: "danfe" });
	return printInBrowser(html);
}

function printInBrowser(html: string): Promise<{ ok: boolean; error?: string }> {
	return new Promise((resolve) => {
		const frame = document.createElement("iframe");
		frame.style.cssText = "position:fixed;width:0;height:0;border:0;right:0;bottom:0";
		document.body.appendChild(frame);
		const doc = frame.contentDocument;
		const win = frame.contentWindow;
		if (!doc || !win) {
			frame.remove();
			resolve({ ok: false, error: "Não foi possível preparar a impressão." });
			return;
		}
		doc.open();
		doc.write(html);
		doc.close();
		// Espera a logo carregar (até 3 s) antes de imprimir.
		const images = Array.from(doc.images).map((img) =>
			img.complete ? Promise.resolve() : new Promise((r) => (img.onload = img.onerror = r)),
		);
		void Promise.race([Promise.all(images), new Promise((r) => setTimeout(r, 3000))]).then(() => {
			win.focus();
			win.print();
			setTimeout(() => frame.remove(), 1000);
			resolve({ ok: true });
		});
	});
}
