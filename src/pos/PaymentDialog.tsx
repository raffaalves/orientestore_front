"use client";

import { Banknote, CheckCircle2, CreditCard, Gift, Loader2, Printer, QrCode, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { installmentOptions, type PaymentChoice, type PaymentMethod, type PaymentType } from "./config";
import { formatCpf, formatMoney, isValidCpf, onlyDigits, parseMoney, round2 } from "./format";
import { inputClass, Modal } from "./Modal";
import { NfcePanel } from "./NfcePanel";
import { fetchPaymentMethods } from "./oriente";
import { printReceipt } from "./printer";
import { type Receipt } from "./receipt";
import { type SaleResult } from "./sale";

type DoneSale = SaleResult & { receipt: Receipt };
type PrintState = { status: "idle" | "printing" | "done" | "error"; message?: string };

const ICONS: Record<PaymentType, typeof QrCode> = {
	pix: QrCode,
	dinheiro: Banknote,
	credito: CreditCard,
	debito: Wallet,
	outro: Gift,
};

export function PaymentDialog({
	total,
	cashbackEarned,
	cashbackDays,
	customerCpf,
	onConfirm,
	onClose,
	onNewSale,
}: {
	total: number;
	cashbackEarned: number;
	cashbackDays: number | null;
	/** CPF do cliente identificado na venda (sugestão para a NFC-e). */
	customerCpf: string;
	onConfirm: (
		payment: PaymentChoice,
		cashReceived: number | null,
		onStep: (s: string) => void,
	) => Promise<DoneSale>;
	onClose: () => void;
	onNewSale: () => void;
}) {
	const [methods, setMethods] = useState<PaymentMethod[] | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [method, setMethod] = useState<PaymentMethod | null>(null);
	const [installments, setInstallments] = useState(1);
	const [cash, setCash] = useState("");
	const [step, setStep] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [result, setResult] = useState<DoneSale | null>(null);
	const [print, setPrint] = useState<PrintState>({ status: "idle" });
	// NFC-e é opcional: o caixa marca quando o cliente quiser a nota.
	const [wantNfce, setWantNfce] = useState(false);
	const [nfceCpf, setNfceCpf] = useState(customerCpf ? formatCpf(customerCpf) : "");
	const nfceDigits = onlyDigits(nfceCpf);
	const nfceCpfOk = !wantNfce || nfceDigits.length === 0 || isValidCpf(nfceDigits);

	const runPrint = async (receipt: Receipt, auto: boolean) => {
		setPrint({ status: "printing" });
		try {
			const res = await printReceipt(receipt, auto);
			if (res.skipped) setPrint({ status: "idle" });
			else if (res.ok) setPrint({ status: "done" });
			else setPrint({ status: "error", message: res.error || "Falha na impressão." });
		} catch (e) {
			setPrint({ status: "error", message: (e as Error).message });
		}
	};

	// Impressão automática ao concluir (no app Windows, se habilitada nele).
	// Com NFC-e pedida, o que sai sozinho é o DANFE (NfcePanel), não o comprovante.
	useEffect(() => {
		if (result && !wantNfce) void runPrint(result.receipt, true);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [result]);

	useEffect(() => {
		let cancelled = false;
		fetchPaymentMethods()
			.then((list) => !cancelled && setMethods(list))
			.catch((e: Error) => !cancelled && setLoadError(e.message));
		return () => {
			cancelled = true;
		};
	}, []);

	const isCash = method?.tipo === "dinheiro";
	const options = method ? installmentOptions(total, method) : [1];
	const received = cash ? parseMoney(cash) : NaN;
	const change = round2(received - total);
	const cashOk = !isCash || (!Number.isNaN(received) && change >= 0);
	const busy = step !== null;

	const choose = (m: PaymentMethod) => {
		setMethod(m);
		setInstallments(1);
	};

	const confirm = async () => {
		if (!method || !cashOk || !nfceCpfOk) return;
		setError(null);
		setStep("Enviando…");
		try {
			setResult(await onConfirm({ method, installments }, isCash ? received : null, setStep));
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setStep(null);
		}
	};

	if (result) {
		return (
			<Modal title="Venda concluída">
				<div className="space-y-5 text-center">
					<CheckCircle2 className="mx-auto h-16 w-16 text-emerald-400" />
					<div>
						<p className="text-neutral-400">Pedido</p>
						<p className="text-3xl font-bold">#{result.number}</p>
					</div>
					<div className="rounded-xl bg-black p-4">
						<div className="flex justify-between text-neutral-400">
							<span>Total</span>
							<span className="font-semibold text-white">{formatMoney(result.total)}</span>
						</div>
						{cashbackEarned > 0 && (
							<div className="mt-2 flex justify-between text-emerald-400">
								<span>Cashback gerado</span>
								<span className="font-semibold">
									{formatMoney(cashbackEarned)}
									{cashbackDays ? ` · ${cashbackDays} dias` : ""}
								</span>
							</div>
						)}
						{result.change != null && (
							<div className="mt-2 flex justify-between text-lg">
								<span>Troco</span>
								<span className="font-bold text-emerald-400">{formatMoney(result.change)}</span>
							</div>
						)}
					</div>
					{print.status === "done" && (
						<p className="text-sm text-neutral-400">Comprovante enviado para a impressora.</p>
					)}
					{print.status === "error" && (
						<p className="rounded-xl bg-red-950 p-3 text-left text-sm text-red-300">
							Comprovante não impresso: {print.message}
						</p>
					)}
					{result.warnings.map((w) => (
						<p key={w} className="rounded-xl bg-amber-950 p-3 text-left text-sm text-amber-300">
							{w}
						</p>
					))}
					<NfcePanel
						orderId={result.orderId}
						initialCpf={wantNfce ? nfceDigits : customerCpf}
						autoEmit={wantNfce}
					/>
					<button
						onClick={() => void runPrint(result.receipt, false)}
						disabled={print.status === "printing"}
						className="flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-700 px-4 py-3 font-semibold hover:bg-neutral-800 disabled:opacity-50"
					>
						{print.status === "printing" ? (
							<Loader2 className="h-5 w-5 animate-spin" />
						) : (
							<Printer className="h-5 w-5" />
						)}
						{print.status === "done" ? "Imprimir novamente" : "Imprimir comprovante"}
					</button>
					<button
						autoFocus
						onClick={onNewSale}
						className="w-full rounded-xl bg-white px-4 py-4 text-lg font-bold text-black hover:bg-neutral-200"
					>
						Nova venda
					</button>
				</div>
			</Modal>
		);
	}

	return (
		<Modal title="Forma de pagamento" onClose={busy ? undefined : onClose}>
			<div className="space-y-5">
				<div className="flex items-baseline justify-between rounded-xl bg-black px-4 py-3">
					<span className="text-neutral-400">Total a pagar</span>
					<span className="text-2xl font-bold">{formatMoney(total)}</span>
				</div>

				{loadError && (
					<p className="rounded-xl bg-red-950 p-3 text-sm text-red-300">
						Não foi possível carregar as formas de pagamento: {loadError}
					</p>
				)}
				{!methods && !loadError && (
					<p className="flex items-center gap-2 text-sm text-neutral-500">
						<Loader2 className="h-4 w-4 animate-spin" /> Carregando formas de pagamento…
					</p>
				)}
				<div className="grid grid-cols-2 gap-3">
					{(methods ?? []).map((m) => {
						const Icon = ICONS[m.tipo] ?? Gift;
						const active = method?.codigo === m.codigo;
						return (
							<button
								key={m.codigo}
								disabled={busy}
								onClick={() => choose(m)}
								aria-pressed={active}
								className={`flex flex-col items-center gap-2 rounded-xl border px-3 py-5 font-medium transition ${
									active
										? "border-white bg-white text-black"
										: "border-neutral-800 text-neutral-200 hover:border-neutral-500"
								}`}
							>
								<Icon className="h-7 w-7" />
								{m.nome}
							</button>
						);
					})}
				</div>

				{method?.tipo === "credito" && (
					<div className="space-y-2">
						<span className="block text-sm text-neutral-400">Parcelamento</span>
						<div className="grid grid-cols-3 gap-2">
							{options.map((n) => (
								<button
									key={n}
									disabled={busy}
									onClick={() => setInstallments(n)}
									aria-pressed={installments === n}
									className={`rounded-xl border px-2 py-2 text-sm transition ${
										installments === n
											? "border-white bg-white font-semibold text-black"
											: "border-neutral-800 text-neutral-200 hover:border-neutral-500"
									}`}
								>
									<span className="block font-semibold">{n === 1 ? "À vista" : `${n}x`}</span>
									<span className="block text-xs opacity-70">{formatMoney(round2(total / n))}</span>
								</button>
							))}
						</div>
						{options.length < Math.max(method.parcelas_max, 1) && (
							<p className="text-xs text-neutral-500">
								Parcela mínima de {formatMoney(Number(method.parcela_minima))}.
							</p>
						)}
					</div>
				)}

				{isCash && (
					<div className="space-y-2">
						<label className="block">
							<span className="mb-1 block text-sm text-neutral-400">Valor recebido</span>
							<input
								autoFocus
								inputMode="decimal"
								value={cash}
								onChange={(e) => setCash(e.target.value)}
								onKeyDown={(e) => e.key === "Enter" && confirm()}
								placeholder={formatMoney(total)}
								className={`${inputClass} text-lg`}
							/>
						</label>
						{cash && (
							<p
								className={`flex justify-between text-lg ${
									change >= 0 ? "text-emerald-400" : "text-red-400"
								}`}
							>
								<span>{change >= 0 ? "Troco" : "Faltam"}</span>
								<span className="font-bold">
									{Number.isNaN(change) ? "—" : formatMoney(Math.abs(change))}
								</span>
							</p>
						)}
					</div>
				)}

				<div className="space-y-2 rounded-xl border border-neutral-800 p-3">
					<label className="flex cursor-pointer items-center gap-3">
						<input
							type="checkbox"
							checked={wantNfce}
							disabled={busy}
							onChange={(e) => setWantNfce(e.target.checked)}
							className="h-5 w-5 rounded border-neutral-600 bg-black text-emerald-500"
						/>
						<span className="font-medium">Emitir NFC-e</span>
					</label>
					{wantNfce && (
						<label className="block">
							<span className="mb-1 block text-sm text-neutral-400">CPF na nota (opcional)</span>
							<input
								inputMode="numeric"
								value={nfceCpf}
								disabled={busy}
								onChange={(e) => setNfceCpf(formatCpf(e.target.value))}
								placeholder="000.000.000-00"
								className={inputClass}
							/>
							{!nfceCpfOk && <span className="mt-1 block text-sm text-red-400">CPF inválido.</span>}
						</label>
					)}
				</div>

				{error && (
					<p className="whitespace-pre-line rounded-xl bg-red-950 p-3 text-sm text-red-300" role="alert">
						{error}
					</p>
				)}

				<button
					onClick={confirm}
					disabled={!method || !cashOk || !nfceCpfOk || busy}
					className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-4 text-lg font-bold text-black hover:bg-emerald-400 disabled:bg-neutral-800 disabled:text-neutral-500"
				>
					{busy && <Loader2 className="h-5 w-5 animate-spin" />}
					{busy ? step : "Confirmar pagamento"}
				</button>
			</div>
		</Modal>
	);
}
