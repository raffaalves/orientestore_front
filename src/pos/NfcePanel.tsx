"use client";

import { FileText, Loader2, Printer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatCpf, isValidCpf, onlyDigits } from "./format";
import { inputClass } from "./Modal";
import { emitNfce, type Nfce } from "./oriente";
import { printDanfe } from "./printer";

type PrintState = { status: "idle" | "printing" | "done" | "error"; message?: string };

/**
 * NFC-e opcional da venda concluída. `autoEmit`: o caixa já pediu a nota na
 * tela de pagamento, então emite e imprime o DANFE sozinho.
 */
export function NfcePanel({
	orderId,
	initialCpf,
	autoEmit,
}: {
	orderId: string;
	initialCpf: string;
	autoEmit: boolean;
}) {
	const [open, setOpen] = useState(autoEmit);
	const [cpf, setCpf] = useState(initialCpf ? formatCpf(initialCpf) : "");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [nfce, setNfce] = useState<Nfce | null>(null);
	const [print, setPrint] = useState<PrintState>({ status: "idle" });
	const started = useRef(false);

	const digits = onlyDigits(cpf);
	const cpfOk = digits.length === 0 || isValidCpf(digits);

	const runPrint = async (html: string, auto: boolean) => {
		if (!html) {
			setPrint({ status: "error", message: "DANFE não disponível para impressão. Tente reimprimir." });
			return;
		}
		setPrint({ status: "printing" });
		try {
			const res = await printDanfe(html, auto);
			if (res.skipped) setPrint({ status: "idle" });
			else if (res.ok) setPrint({ status: "done" });
			else setPrint({ status: "error", message: res.error || "Falha na impressão." });
		} catch (e) {
			setPrint({ status: "error", message: (e as Error).message });
		}
	};

	const emit = async (auto: boolean) => {
		if (!cpfOk || busy) return;
		setBusy(true);
		setError(null);
		try {
			const result = await emitNfce(orderId, digits);
			setNfce(result);
			void runPrint(result.danfe_html, auto);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setBusy(false);
		}
	};

	useEffect(() => {
		if (autoEmit && !started.current) {
			started.current = true;
			void emit(true);
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [autoEmit]);

	if (nfce) {
		return (
			<div className="space-y-2 rounded-xl border border-emerald-900 bg-emerald-950/40 p-4 text-left">
				<p className="flex items-center gap-2 font-semibold text-emerald-300">
					<FileText className="h-5 w-5" /> NFC-e nº {nfce.numero} autorizada
				</p>
				<p className="text-sm text-neutral-400">
					Série {nfce.serie}
					{nfce.cpf ? ` · CPF ${formatCpf(nfce.cpf)}` : " · sem CPF"}
				</p>
				{nfce.homologacao && (
					<p className="text-xs text-amber-300">Ambiente de testes: nota sem valor fiscal.</p>
				)}
				{print.status === "error" && (
					<p className="rounded-lg bg-red-950 p-2 text-sm text-red-300">
						NFC-e não impressa: {print.message}
					</p>
				)}
				<button
					onClick={() => void runPrint(nfce.danfe_html, false)}
					disabled={print.status === "printing"}
					className="flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-700 px-4 py-2 font-semibold hover:bg-neutral-800 disabled:opacity-50"
				>
					{print.status === "printing" ? (
						<Loader2 className="h-5 w-5 animate-spin" />
					) : (
						<Printer className="h-5 w-5" />
					)}
					{print.status === "done" ? "Imprimir NFC-e novamente" : "Imprimir NFC-e"}
				</button>
			</div>
		);
	}

	if (!open) {
		return (
			<button
				onClick={() => setOpen(true)}
				className="flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-700 px-4 py-3 font-semibold hover:bg-neutral-800"
			>
				<FileText className="h-5 w-5" /> Emitir NFC-e
			</button>
		);
	}

	return (
		<div className="space-y-3 rounded-xl border border-neutral-800 p-4 text-left">
			<p className="flex items-center gap-2 font-semibold">
				<FileText className="h-5 w-5" /> Nota fiscal (NFC-e)
			</p>
			<label className="block">
				<span className="mb-1 block text-sm text-neutral-400">CPF na nota (opcional)</span>
				<input
					inputMode="numeric"
					value={cpf}
					disabled={busy}
					onChange={(e) => setCpf(formatCpf(e.target.value))}
					onKeyDown={(e) => e.key === "Enter" && void emit(false)}
					placeholder="000.000.000-00"
					className={inputClass}
				/>
			</label>
			{!cpfOk && digits.length === 11 && <p className="text-sm text-red-400">CPF inválido.</p>}
			{error && (
				<p className="whitespace-pre-line rounded-lg bg-red-950 p-2 text-sm text-red-300" role="alert">
					{error}
				</p>
			)}
			<button
				onClick={() => void emit(false)}
				disabled={busy || !cpfOk}
				className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 font-bold text-black hover:bg-neutral-200 disabled:bg-neutral-800 disabled:text-neutral-500"
			>
				{busy && <Loader2 className="h-5 w-5 animate-spin" />}
				{busy ? "Emitindo NFC-e…" : error ? "Tentar de novo" : "Emitir NFC-e"}
			</button>
		</div>
	);
}
