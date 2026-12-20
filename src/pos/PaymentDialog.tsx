"use client";

import {
	Banknote,
	CheckCircle2,
	CreditCard,
	Gift,
	Loader2,
	Plus,
	Printer,
	QrCode,
	Wallet,
	X,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
	installmentOptions,
	paymentLabel,
	type PaymentMethod,
	type PaymentPart,
	type PaymentType,
} from "./config";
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
	onConfirm: (payments: PaymentPart[], onStep: (s: string) => void) => Promise<DoneSale>;
	onClose: () => void;
	onNewSale: () => void;
}) {
	const [methods, setMethods] = useState<PaymentMethod[] | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);
	// Formas já lançadas (pagamento dividido) + a forma em edição.
	const [parts, setParts] = useState<PaymentPart[]>([]);
	const [method, setMethod] = useState<PaymentMethod | null>(null);
	const [installments, setInstallments] = useState(1);
	const [amount, setAmount] = useState("");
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

	const busy = step !== null;
	const paid = round2(parts.reduce((sum, p) => sum + p.amount, 0));
	const remaining = round2(total - paid);

	// Forma em edição: valor em branco = o que falta pagar. Só o dinheiro pode
	// passar do que falta (a diferença é troco).
	const isCash = method?.tipo === "dinheiro";
	const typed = amount.trim() ? parseMoney(amount) : remaining;
	const applied = round2(isCash ? Math.min(typed, remaining) : typed);
	const amountError =
		!method || !amount.trim()
			? null
			: Number.isNaN(typed) || typed <= 0
			? "Valor inválido."
			: !isCash && typed > remaining + 0.001
			? `Maior que o restante (${formatMoney(remaining)}).`
			: null;
	const options = method ? installmentOptions(applied, method) : [1];
	const chosenInstallments = options.includes(installments) ? installments : 1;
	const draft: PaymentPart | null =
		method && remaining > 0 && !amountError && applied > 0
			? { method, installments: chosenInstallments, amount: applied, received: isCash ? round2(typed) : null }
			: null;
	const draftChange = draft && isCash ? round2(typed - remaining) : 0;
	const finalParts = remaining <= 0 ? parts : draft && draft.amount >= remaining ? [...parts, draft] : null;
	const canConfirm = !!finalParts && nfceCpfOk && !busy;

	const choose = (m: PaymentMethod) => {
		setMethod(m);
		setInstallments(1);
		setAmount("");
	};

	const addPart = () => {
		if (!draft) return;
		setParts((list) => [...list, draft]);
		setMethod(null);
		setInstallments(1);
		setAmount("");
	};

	const removePart = (index: number) => setParts((list) => list.filter((_, i) => i !== index));

	const confirm = async () => {
		if (!finalParts || !nfceCpfOk || busy) return;
		setError(null);
		setStep("Enviando…");
		try {
			setResult(await onConfirm(finalParts, setStep));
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
					<div className="rounded-xl bg-neutral-950 p-4">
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
						{result.receipt.payments.length > 1 &&
							result.receipt.payments.map((p, i) => (
								<div key={i} className="mt-2 flex justify-between text-sm text-neutral-400">
									<span>{p.label}</span>
									<span className="tabular-nums text-neutral-200">{formatMoney(p.amount)}</span>
								</div>
							))}
						{result.change != null && result.change > 0 && (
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
						className="flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-600 px-4 py-3 font-semibold hover:bg-neutral-800 disabled:opacity-50"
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
		<Modal title="Pagamento" size="xl" onClose={busy ? undefined : onClose}>
			<div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_320px]">
				{/* Escolha da forma */}
				<div className="space-y-5">
					{loadError && (
						<p className="rounded-xl bg-red-950 p-3 text-sm text-red-300">
							Não foi possível carregar as formas de pagamento: {loadError}
						</p>
					)}
					{!methods && !loadError && (
						<p className="flex items-center gap-2 text-sm text-neutral-400">
							<Loader2 className="h-4 w-4 animate-spin" /> Carregando formas de pagamento…
						</p>
					)}

					{remaining > 0 ? (
						<>
							<div>
								<p className="mb-2 text-sm text-neutral-400">
									{parts.length === 0
										? "Forma de pagamento"
										: `Próxima forma · faltam ${formatMoney(remaining)}`}
								</p>
								<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
									{(methods ?? []).map((m) => {
										const Icon = ICONS[m.tipo] ?? Gift;
										const active = method?.codigo === m.codigo;
										return (
											<button
												key={m.codigo}
												disabled={busy}
												onClick={() => choose(m)}
												aria-pressed={active}
												className={`flex flex-col items-center gap-2 rounded-xl border px-3 py-5 text-center font-medium transition ${
													active
														? "border-white bg-white text-black"
														: "border-neutral-700 bg-neutral-800/60 text-neutral-100 hover:border-neutral-400 hover:bg-neutral-800"
												}`}
											>
												<Icon className="h-7 w-7" />
												{m.nome}
											</button>
										);
									})}
								</div>
							</div>

							{method && (
								<div className="space-y-4 rounded-xl border border-neutral-700 bg-neutral-950/60 p-4">
									<label className="block">
										<span className="mb-1 block text-sm text-neutral-400">
											{isCash ? "Valor recebido em dinheiro" : `Valor no ${method.nome.toLowerCase()}`}
										</span>
										<input
											key={method.codigo}
											autoFocus
											inputMode="decimal"
											value={amount}
											disabled={busy}
											onChange={(e) => setAmount(e.target.value)}
											onKeyDown={(e) => {
												if (e.key !== "Enter") return;
												if (finalParts) void confirm();
												else addPart();
											}}
											placeholder={formatMoney(remaining)}
											className={`${inputClass} text-lg`}
										/>
										<span className="mt-1 block text-xs text-neutral-500">
											Em branco = {formatMoney(remaining)} (todo o restante).
										</span>
										{amountError && <span className="mt-1 block text-sm text-red-400">{amountError}</span>}
									</label>

									{isCash && draft && draftChange > 0 && (
										<p className="flex justify-between text-lg text-emerald-400">
											<span>Troco</span>
											<span className="font-bold tabular-nums">{formatMoney(draftChange)}</span>
										</p>
									)}

									{method.tipo === "credito" && draft && (
										<div className="space-y-2">
											<span className="block text-sm text-neutral-400">Parcelamento</span>
											<div className="grid grid-cols-3 gap-2 lg:grid-cols-4">
												{options.map((n) => (
													<button
														key={n}
														disabled={busy}
														onClick={() => setInstallments(n)}
														aria-pressed={chosenInstallments === n}
														className={`rounded-xl border px-2 py-2 text-sm transition ${
															chosenInstallments === n
																? "border-white bg-white font-semibold text-black"
																: "border-neutral-700 text-neutral-200 hover:border-neutral-400"
														}`}
													>
														<span className="block font-semibold">{n === 1 ? "À vista" : `${n}x`}</span>
														<span className="block text-xs opacity-70">
															{formatMoney(round2(applied / n))}
														</span>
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

									{draft && draft.amount < remaining && (
										<button
											onClick={addPart}
											disabled={busy}
											className="flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-500 px-4 py-3 font-semibold hover:bg-neutral-800"
										>
											<Plus className="h-5 w-5" /> Lançar {formatMoney(draft.amount)} e pagar o resto com
											outra forma
										</button>
									)}
								</div>
							)}

							{!method && parts.length === 0 && (
								<p className="text-xs text-neutral-500">
									Cliente vai pagar com mais de uma forma? Escolha a primeira, digite o valor dela e lance;
									depois escolha a próxima.
								</p>
							)}
						</>
					) : (
						<p className="flex items-center gap-2 rounded-xl border border-emerald-800 bg-emerald-950/40 p-4 text-emerald-300">
							<CheckCircle2 className="h-5 w-5 shrink-0" /> Valor total coberto. Para trocar uma forma,
							remova-a no resumo.
						</p>
					)}

					<div className="space-y-2 rounded-xl border border-neutral-700 p-3">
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
				</div>

				{/* Resumo */}
				<aside className="flex flex-col gap-4 rounded-xl bg-neutral-950 p-4 md:self-start">
					<div>
						<p className="text-sm text-neutral-400">Total a pagar</p>
						<p className="text-3xl font-bold tabular-nums">{formatMoney(total)}</p>
					</div>

					{parts.length > 0 && (
						<ul className="space-y-2 border-t border-neutral-800 pt-3">
							{parts.map((p, i) => (
								<li key={i} className="flex items-center gap-2 text-sm">
									<span className="min-w-0 flex-1">
										<span className="block truncate text-neutral-200">{paymentLabel(p)}</span>
										{p.received != null && p.received > p.amount && (
											<span className="block text-xs text-neutral-500">
												Recebido {formatMoney(p.received)} · troco{" "}
												{formatMoney(round2(p.received - p.amount))}
											</span>
										)}
									</span>
									<span className="font-semibold tabular-nums">{formatMoney(p.amount)}</span>
									<button
										onClick={() => removePart(i)}
										disabled={busy}
										className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-800 hover:text-red-400"
										aria-label={`Remover ${paymentLabel(p)}`}
									>
										<X className="h-4 w-4" />
									</button>
								</li>
							))}
						</ul>
					)}

					<div className="space-y-1 border-t border-neutral-800 pt-3 text-sm">
						<div className="flex justify-between text-neutral-400">
							<span>Pago</span>
							<span className="tabular-nums">{formatMoney(paid)}</span>
						</div>
						<div
							className={`flex justify-between text-lg font-semibold ${
								remaining > 0 ? "text-amber-400" : "text-emerald-400"
							}`}
						>
							<span>{remaining > 0 ? "Falta" : "Completo"}</span>
							<span className="tabular-nums">{formatMoney(Math.max(remaining, 0))}</span>
						</div>
					</div>

					{error && (
						<p className="whitespace-pre-line rounded-xl bg-red-950 p-3 text-sm text-red-300" role="alert">
							{error}
						</p>
					)}

					<button
						onClick={confirm}
						disabled={!canConfirm}
						className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-4 text-lg font-bold text-black hover:bg-emerald-400 disabled:bg-neutral-800 disabled:text-neutral-500"
					>
						{busy && <Loader2 className="h-5 w-5 animate-spin" />}
						{busy ? step : "Confirmar pagamento"}
					</button>
				</aside>
			</div>
		</Modal>
	);
}
