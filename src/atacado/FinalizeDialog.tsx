"use client";

import { CalendarDays, CheckCircle2, FileDown, Loader2, X } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { downloadWholesalePdf, type WholesalePdf } from "./pdf";
import { deliveryLabel, type Delivery, type WholesaleSaleResult } from "./sale";
import { installmentOptions, paymentLabel, type PaymentChoice, type PaymentMethod } from "@/pos/config";
import { formatMoney, parseMoney, round2 } from "@/pos/format";
import { fetchPaymentMethods } from "@/pos/oriente";

export type FinalizeData = {
	shipping: number;
	delivery: Delivery;
	payment: PaymentChoice;
	notes: string;
	total: number;
};

type DoneSale = WholesaleSaleResult & { pdf: WholesalePdf };

const field =
	"w-full rounded-xl border-neutral-300 bg-white px-3 py-2.5 text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:ring-neutral-900";

function Option({
	checked,
	onChange,
	children,
}: {
	checked: boolean;
	onChange: () => void;
	children: ReactNode;
}) {
	return (
		<label
			className={`flex flex-1 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium ${
				checked ? "border-neutral-900 bg-neutral-50" : "border-neutral-300 bg-white hover:border-neutral-500"
			}`}
		>
			<input
				type="radio"
				checked={checked}
				onChange={onChange}
				className="h-4 w-4 border-neutral-400 text-neutral-900 focus:ring-neutral-900"
			/>
			{children}
		</label>
	);
}

export function FinalizeDialog({
	subtotal,
	onClose,
	onConfirm,
	onNewSale,
}: {
	subtotal: number;
	onClose: () => void;
	onConfirm: (data: FinalizeData, onStep: (s: string) => void) => Promise<DoneSale>;
	onNewSale: () => void;
}) {
	const [methods, setMethods] = useState<PaymentMethod[] | null>(null);
	const [methodsError, setMethodsError] = useState<string | null>(null);
	const [methodCode, setMethodCode] = useState("");
	const [installments, setInstallments] = useState(1);
	const [withShipping, setWithShipping] = useState(false);
	const [shippingInput, setShippingInput] = useState("");
	const [deliveryKind, setDeliveryKind] = useState<"agora" | "futura">("agora");
	const [futureMode, setFutureMode] = useState<"data" | "maos">("data");
	const [date, setDate] = useState("");
	const dateRef = useRef<HTMLInputElement>(null);
	const openCalendar = () => {
		const input = dateRef.current;
		if (!input) return;
		try {
			input.showPicker();
		} catch {
			input.focus();
		}
	};
	const [notes, setNotes] = useState("");
	const [step, setStep] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [result, setResult] = useState<DoneSale | null>(null);
	const [pdfBusy, setPdfBusy] = useState(false);
	const [pdfError, setPdfError] = useState<string | null>(null);

	const savePdf = async (pdf: WholesalePdf) => {
		setPdfBusy(true);
		setPdfError(null);
		try {
			await downloadWholesalePdf(pdf);
		} catch (e) {
			setPdfError(`Não foi possível gerar o PDF: ${(e as Error).message}`);
		} finally {
			setPdfBusy(false);
		}
	};

	// PDF do pedido baixado automaticamente ao fim da venda.
	const autoPdf = useRef<string | null>(null);
	useEffect(() => {
		if (!result || autoPdf.current === result.orderId) return;
		autoPdf.current = result.orderId;
		void savePdf(result.pdf);
	}, [result]);

	useEffect(() => {
		fetchPaymentMethods()
			.then((list) => {
				setMethods(list);
				if (list[0]) setMethodCode(list[0].codigo);
			})
			.catch((e: Error) => setMethodsError(e.message));
	}, []);

	const busy = step != null;
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && !result && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [busy, result, onClose]);

	const shippingValue = withShipping ? parseMoney(shippingInput) : 0;
	const shippingInvalid = withShipping && (Number.isNaN(shippingValue) || shippingValue <= 0);
	const shipping = shippingInvalid ? 0 : round2(shippingValue);
	const total = round2(subtotal + shipping);
	const method = methods?.find((m) => m.codigo === methodCode) ?? null;
	const installmentList = useMemo(() => (method ? installmentOptions(total, method) : [1]), [method, total]);
	const dateMissing = deliveryKind === "futura" && futureMode === "data" && !date;
	const today = new Date().toLocaleDateString("sv");

	useEffect(() => {
		if (!installmentList.includes(installments)) setInstallments(1);
	}, [installmentList, installments]);

	const confirm = async () => {
		if (!method) return;
		setError(null);
		setStep("Enviando…");
		try {
			const delivery: Delivery =
				deliveryKind === "agora"
					? { kind: "agora" }
					: { kind: "futura", date: futureMode === "data" ? date : null };
			setResult(
				await onConfirm({ shipping, delivery, payment: { method, installments }, notes, total }, setStep),
			);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setStep(null);
		}
	};

	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/40 p-4">
			<div
				role="dialog"
				aria-modal="true"
				aria-label="Finalizar venda de atacado"
				className="flex max-h-[92vh] w-full max-w-xl flex-col rounded-2xl bg-white text-neutral-900 shadow-2xl"
			>
				<header className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
					<h2 className="text-lg font-semibold">{result ? "Venda registrada" : "Finalizar venda"}</h2>
					{!busy && !result && (
						<button
							onClick={onClose}
							className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-100"
							aria-label="Fechar"
						>
							<X className="h-5 w-5" />
						</button>
					)}
				</header>

				{result ? (
					<div className="space-y-4 overflow-y-auto p-5 text-center">
						<CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
						<p className="text-2xl font-bold">Pedido #{result.number}</p>
						<p className="text-lg tabular-nums">{formatMoney(result.total)}</p>
						{result.warnings.map((w) => (
							<p key={w} className="rounded-xl bg-amber-50 px-4 py-2 text-left text-sm text-amber-800">
								{w}
							</p>
						))}
						{pdfError && (
							<p className="rounded-xl bg-red-50 px-4 py-2 text-left text-sm text-red-700">{pdfError}</p>
						)}
						<button
							onClick={() => void savePdf(result.pdf)}
							disabled={pdfBusy}
							className="flex w-full items-center justify-center gap-2 rounded-xl border border-neutral-900 px-4 py-3 font-semibold text-neutral-900 hover:bg-neutral-50 disabled:opacity-50"
						>
							{pdfBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <FileDown className="h-5 w-5" />}
							Baixar PDF do pedido
						</button>
						<button
							onClick={onNewSale}
							className="w-full rounded-xl bg-neutral-900 px-4 py-3 font-semibold text-white hover:bg-neutral-700"
						>
							Nova venda
						</button>
					</div>
				) : (
					<div className="space-y-5 overflow-y-auto p-5">
						{/* Frete */}
						<section className="space-y-2">
							<h3 className="text-sm font-semibold text-neutral-600">Frete</h3>
							<div className="flex gap-2">
								<Option checked={!withShipping} onChange={() => setWithShipping(false)}>
									Sem frete
								</Option>
								<Option checked={withShipping} onChange={() => setWithShipping(true)}>
									Com frete
								</Option>
							</div>
							{withShipping && (
								<label className="block">
									<span className="mb-1 block text-xs text-neutral-500">
										Valor combinado com o cliente (R$)
									</span>
									<input
										autoFocus
										inputMode="decimal"
										value={shippingInput}
										onChange={(e) => setShippingInput(e.target.value)}
										placeholder="0,00"
										className={`${field} tabular-nums ${
											shippingInvalid && shippingInput ? "border-red-500" : ""
										}`}
									/>
								</label>
							)}
						</section>

						{/* Entrega */}
						<section className="space-y-2">
							<h3 className="text-sm font-semibold text-neutral-600">Entrega</h3>
							<div className="flex gap-2">
								<Option checked={deliveryKind === "agora"} onChange={() => setDeliveryKind("agora")}>
									Cliente leva agora
								</Option>
								<Option checked={deliveryKind === "futura"} onChange={() => setDeliveryKind("futura")}>
									Venda futura
								</Option>
							</div>
							{deliveryKind === "futura" && (
								<div className="space-y-2 rounded-xl border border-neutral-300 bg-neutral-200 p-3">
									<p className="text-sm font-semibold text-neutral-800">Previsão de entrega</p>
									<div className="flex flex-wrap items-center gap-2">
										<Option checked={futureMode === "data"} onChange={() => setFutureMode("data")}>
											Data
										</Option>
										<Option checked={futureMode === "maos"} onChange={() => setFutureMode("maos")}>
											Retirada em mãos
										</Option>
									</div>
									{futureMode === "data" && (
										<div className="flex gap-2">
											<input
												ref={dateRef}
												type="date"
												min={today}
												value={date}
												onChange={(e) => setDate(e.target.value)}
												onClick={openCalendar}
												className={field}
											/>
											<button
												type="button"
												onClick={openCalendar}
												className="flex shrink-0 items-center gap-1.5 rounded-xl border border-neutral-900 bg-neutral-900 px-3 text-sm font-medium text-white hover:bg-neutral-700"
											>
												<CalendarDays className="h-4 w-4" /> Calendário
											</button>
										</div>
									)}
									<p className="text-xs text-neutral-600">
										O estoque fica reservado e o pedido aparece como não entregue até a entrega.
									</p>
								</div>
							)}
						</section>

						{/* Pagamento */}
						<section className="space-y-2">
							<h3 className="text-sm font-semibold text-neutral-600">Pagamento</h3>
							{methodsError ? (
								<p className="text-sm text-red-600">{methodsError}</p>
							) : !methods ? (
								<p className="text-sm text-neutral-400">Carregando formas de pagamento…</p>
							) : (
								<div className="flex gap-2">
									<select
										value={methodCode}
										onChange={(e) => setMethodCode(e.target.value)}
										className={field}
									>
										{methods.map((m) => (
											<option key={m.codigo} value={m.codigo}>
												{m.nome}
											</option>
										))}
									</select>
									{installmentList.length > 1 && (
										<select
											value={installments}
											onChange={(e) => setInstallments(Number(e.target.value))}
											className={`${field} w-40`}
											aria-label="Parcelas"
										>
											{installmentList.map((n) => (
												<option key={n} value={n}>
													{n === 1 ? "À vista" : `${n}x ${formatMoney(total / n)}`}
												</option>
											))}
										</select>
									)}
								</div>
							)}
						</section>

						<label className="block">
							<span className="mb-1 block text-sm font-semibold text-neutral-600">Observações</span>
							<textarea
								value={notes}
								onChange={(e) => setNotes(e.target.value)}
								rows={2}
								placeholder="Opcional"
								className={field}
							/>
						</label>

						<section className="space-y-1 rounded-xl bg-neutral-50 p-4 text-sm">
							<div className="flex justify-between text-neutral-600">
								<span>Produtos</span>
								<span className="tabular-nums">{formatMoney(subtotal)}</span>
							</div>
							<div className="flex justify-between text-neutral-600">
								<span>Frete</span>
								<span className="tabular-nums">{shipping > 0 ? formatMoney(shipping) : "—"}</span>
							</div>
							<div className="flex items-baseline justify-between border-t border-neutral-200 pt-2">
								<span className="font-semibold">TOTAL</span>
								<span className="text-2xl font-bold tabular-nums">{formatMoney(total)}</span>
							</div>
							{method && (
								<p className="text-xs text-neutral-500">
									{paymentLabel({ method, installments })} ·{" "}
									{deliveryKind === "agora"
										? deliveryLabel({ kind: "agora" })
										: deliveryLabel({ kind: "futura", date: futureMode === "data" ? date || null : null })}
								</p>
							)}
						</section>

						{error && (
							<p className="whitespace-pre-line rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">
								{error}
							</p>
						)}

						<button
							onClick={confirm}
							disabled={busy || !method || shippingInvalid || dateMissing}
							className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-4 text-lg font-bold text-white hover:bg-emerald-500 disabled:bg-neutral-200 disabled:text-neutral-400"
						>
							{busy && <Loader2 className="h-5 w-5 animate-spin" />}
							{step ?? "CONFIRMAR VENDA"}
						</button>
					</div>
				)}
			</div>
		</div>
	);
}
