/**
 * TEF (SiTef / Cielo) pelo pinpad do caixa.
 *
 * Só existe no app Windows (desktop/): `window.orienteDesktop.tef`. No navegador
 * não aparece e o cartão é lançado pela maquininha avulsa (NSU e autorização).
 *
 * Fluxo (manual "SiTef - Interface Simplificada"): cada cartão é cobrado com o
 * mesmo documento (cupom + data) da venda; as transações aprovadas ficam
 * pendentes até o pedido ser gravado (finish confirma) ou o caixa desistir
 * (finish desfaz, estornando todos os cartões da venda).
 */
import { desktop } from "./printer";

/** Evento da transação: mensagem para o visor ou pergunta ao operador. */
export type TefEvent = {
	ev: "mensagem" | "pergunta";
	/** Comando da CliSiTef (tabela 5.3.1). */
	comando: number;
	tipoCampo?: number;
	min?: number;
	max?: number;
	texto: string;
};

export type TefDoc = { cupom: string; data: string; hora: string };

export type TefPayResult =
	| { ok: true; campos: Record<string, string> }
	| { ok: false; error: string; codigo?: number };

export type TefBridge = {
	info: () => Promise<{ enabled: boolean; label?: string }>;
	pay: (req: { funcao: number; valor: string; doc: TefDoc; operador: string }) => Promise<TefPayResult>;
	finish: (req: { confirma: boolean; doc: TefDoc }) => Promise<{ ok: boolean; error?: string }>;
	/** continua: 0 segue, 1 volta ao campo anterior, -1 encerra. */
	respond: (valor: string, continua: number) => void;
	cancel: () => void;
	onEvent: (cb: (ev: TefEvent) => void) => () => void;
};

export const tefBridge = (): TefBridge | null => (desktop() as { tef?: TefBridge } | null)?.tef ?? null;

/** Funções da CliSiTef (tabela 5.2.2): 2 = débito, 3 = crédito. */
export const tefFunction = (tipo: string) => (tipo === "debito" ? 2 : 3);

/** "1234,50": valor com vírgula e duas casas, como pede a CliSiTef. */
export const tefAmount = (value: number) => value.toFixed(2).replace(".", ",");

/** Documento da venda: cupom sempre crescente (data/hora em ms) e data fiscal AAAAMMDD. */
export function newTefDoc(now = new Date()): TefDoc {
	const pad = (n: number) => String(n).padStart(2, "0");
	return {
		cupom: String(now.getTime()),
		data: `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`,
		hora: `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
	};
}

/**
 * Campos devolvidos pela transação aprovada (tabela 5.3.2): 133 NSU SiTef,
 * 134 NSU do autorizador, 135 autorização, 156 instituição, 121/122 comprovantes.
 */
export function tefProof(campos: Record<string, string>) {
	const nsuHost = (campos["134"] || "").trim();
	const nsuSitef = (campos["133"] || "").trim();
	return {
		nsu: nsuHost || nsuSitef,
		autorizacao: (campos["135"] || "").trim(),
		captura: "tef" as const,
		bandeira: (campos["156"] || "").trim() || undefined,
		nsuSitef: nsuSitef || undefined,
		viaCliente: (campos["121"] || "").replace(/\r/g, "") || undefined,
		viaLoja: (campos["122"] || "").replace(/\r/g, "") || undefined,
	};
}

/** Menu (comandos 21 e 42): "1:Texto;2:Texto;..." ou "classe|1:Texto:cód:tipo;...". */
export function parseTefMenu(texto: string): { value: string; label: string }[] {
	const identified = texto.includes("|");
	const body = identified ? texto.slice(texto.indexOf("|") + 1) : texto;
	return body
		.split(";")
		.map((item) => item.trim())
		.filter(Boolean)
		.map((item) => {
			const [value, ...rest] = item.split(":");
			const label = (identified ? rest[0] ?? "" : rest.join(":")).trim();
			return { value: value.trim(), label: label || value.trim() };
		});
}
