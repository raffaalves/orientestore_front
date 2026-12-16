"use client";

import {
	Gift,
	LogOut,
	Minus,
	Package,
	Plus,
	Search,
	ShoppingCart,
	Trash2,
	User,
	UserCheck,
	X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useClient } from "urql";
import { BrandHorizontal } from "./Brand";
import { CustomerDialog, customerCpf, customerName, customerPhone } from "./CustomerDialog";
import { formatCpf, formatMoney, parseMoney, round2, formatPhone } from "./format";
import { PaymentDialog } from "./PaymentDialog";
import { ProductPanel, type AddToCart } from "./ProductPanel";
import {
	cashbackPercent,
	fetchCashback,
	fetchLeveJunto,
	fetchSellers,
	type Authorizer,
	type CashbackInfo,
	type LeveJunto,
	type Seller,
} from "./oriente";
import { storeAddress } from "./config";
import { buildReceipt } from "./receipt";
import { finalizeSale, type CartLine } from "./sale";
import { variantPromo } from "./promo";
import { PinDialog } from "./PinDialog";
import { type Operator, type PosChannel } from "./session";
import { type PosCustomerFragment } from "@/gql/graphql";

const CHANNEL_KEY = "oriente-pdv:canal";

export function PosScreen({
	operator,
	channels,
	onLogout,
}: {
	operator: Operator;
	channels: PosChannel[];
	onLogout: () => void;
}) {
	const client = useClient();
	const [channelSlug, setChannelSlug] = useState(channels[0].slug);
	const [cart, setCart] = useState<CartLine[]>([]);
	const [customer, setCustomer] = useState<PosCustomerFragment | null>(null);
	const [discountInput, setDiscountInput] = useState("");
	const [dialog, setDialog] = useState<"customer" | "payment" | "pin" | null>(null);
	// Desconto manual autorizado com a senha PDV (vale para o valor autorizado).
	const [discountApproval, setDiscountApproval] = useState<(Authorizer & { valor: number }) | null>(null);
	const [cartNotice, setCartNotice] = useState<string | null>(null);
	const [sellers, setSellers] = useState<Seller[] | null>(null);
	const [sellersError, setSellersError] = useState<string | null>(null);
	const [sellerEmail, setSellerEmail] = useState("");
	const [cashback, setCashback] = useState<CashbackInfo | null>(null);
	const [cashbackError, setCashbackError] = useState<string | null>(null);
	const [useCashback, setUseCashback] = useState(false);
	// Promoção "Leve junto" calculada pelo backend para o carrinho de `key`.
	const [leveJunto, setLeveJunto] = useState<{ key: string; data: LeveJunto | null; error?: string } | null>(
		null,
	);

	const channel = channels.find((c) => c.slug === channelSlug) ?? channels[0];

	// Vendedores da loja: mantém o escolhido; senão, o próprio operador (se for vendedor).
	useEffect(() => {
		let cancelled = false;
		setSellers(null);
		setSellersError(null);
		fetchSellers(channel.slug)
			.then((list) => {
				if (cancelled) return;
				setSellers(list);
				setSellerEmail((current) =>
					list.some((s) => s.email === current)
						? current
						: list.find((s) => s.email === operator.email)?.email ?? "",
				);
			})
			.catch((e: Error) => !cancelled && setSellersError(e.message));
		return () => {
			cancelled = true;
		};
	}, [channel.slug, operator.email]);

	// Regras do cashback + saldo do cliente selecionado.
	useEffect(() => {
		let cancelled = false;
		setUseCashback(false);
		setCashback((current) => (current ? { ...current, saldo: undefined, creditos: undefined } : current));
		setCashbackError(null);
		fetchCashback(customer?.id)
			.then((info) => !cancelled && setCashback(info))
			.catch((e: Error) => !cancelled && setCashbackError(e.message));
		return () => {
			cancelled = true;
		};
	}, [customer?.id]);

	// Lembra a loja escolhida neste computador.
	useEffect(() => {
		try {
			const saved = localStorage.getItem(CHANNEL_KEY);
			if (saved && channels.some((c) => c.slug === saved)) setChannelSlug(saved);
		} catch {
			/* armazenamento indisponível */
		}
	}, [channels]);

	const changeChannel = (slug: string) => {
		if (cart.length > 0 && !confirm("Trocar de loja limpa o carrinho atual. Continuar?")) return;
		setCart([]);
		setDiscountApproval(null);
		setChannelSlug(slug);
		try {
			localStorage.setItem(CHANNEL_KEY, slug);
		} catch {
			/* ignora */
		}
	};

	// Carrinho atual fora do setState: addToCart diz se a unidade entrou
	// (leitor de código de barras mostra "Adicionado" ou o aviso de estoque).
	const cartRef = useRef(cart);
	cartRef.current = cart;

	const addToCart: AddToCart = (product, variant) => {
		const price = variant.pricing?.price?.gross.amount;
		if (price == null) return false;
		const current = cartRef.current.find((l) => l.variantId === variant.id);
		const limit = variant.quantityAvailable ?? null;
		if (current && limit != null && current.quantity >= limit) {
			setCartNotice(`Estoque máximo de ${product.name}: ${limit}`);
			return false;
		}
		cartRef.current = current
			? cartRef.current.map((l) => (l === current ? { ...l, quantity: l.quantity + 1 } : l))
			: [...cartRef.current, { variantId: variant.id, quantity: 1 } as CartLine]; // até o próximo render
		setCart((lines) => {
			const existing = lines.find((l) => l.variantId === variant.id);
			const max = variant.quantityAvailable ?? null;
			if (existing) {
				if (max != null && existing.quantity >= max) {
					setCartNotice(`Estoque máximo de ${product.name}: ${max}`);
					return lines;
				}
				return lines.map((l) =>
					l.variantId === variant.id ? { ...l, quantity: l.quantity + 1, maxQuantity: max } : l,
				);
			}
			return [
				...lines,
				{
					variantId: variant.id,
					productName: product.name,
					variantName: variant.name,
					sku: variant.sku ?? null,
					unitPrice: price,
					listPrice: variantPromo(variant)?.listPrice ?? null,
					quantity: 1,
					maxQuantity: max,
					thumbnail: product.thumbnail?.url ?? null,
				},
			];
		});
		return true;
	};

	const setQuantity = (variantId: string, quantity: number) =>
		setCart((lines) =>
			lines.flatMap((l) => {
				if (l.variantId !== variantId) return [l];
				if (quantity <= 0) return [];
				if (l.maxQuantity != null && quantity > l.maxQuantity) {
					setCartNotice(`Estoque máximo de ${l.productName}: ${l.maxQuantity}`);
					return [l];
				}
				return [{ ...l, quantity }];
			}),
		);

	useEffect(() => {
		if (!cartNotice) return;
		const t = setTimeout(() => setCartNotice(null), 2500);
		return () => clearTimeout(t);
	}, [cartNotice]);

	// "Leve junto": recalcula no backend quando o carrinho ou a loja mudam.
	const cartKey = cart.map((l) => `${l.variantId}:${l.quantity}`).join("|");
	const leveKey = `${channel.slug}#${cartKey}`;
	useEffect(() => {
		if (!cartKey) {
			setLeveJunto(null);
			return;
		}
		let cancelled = false;
		const lines = cartKey.split("|").map((part) => {
			const [variantId, quantity] = part.split(":");
			return { variantId, quantity: Number(quantity) };
		});
		const timer = setTimeout(() => {
			fetchLeveJunto(channel.slug, lines)
				.then((data) => !cancelled && setLeveJunto({ key: leveKey, data }))
				.catch((e: Error) => !cancelled && setLeveJunto({ key: leveKey, data: null, error: e.message }));
		}, 300);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [channel.slug, cartKey, leveKey]);
	// Enquanto o cálculo não volta para este carrinho, não deixa finalizar.
	const leveReady = cart.length === 0 || leveJunto?.key === leveKey;
	const leveData = leveReady ? leveJunto?.data ?? null : null;
	const levePromo =
		leveData && Number(leveData.desconto) > 0
			? {
					name: leveData.descricao || `Leve junto: ${leveData.nome}`,
					value: round2(Number(leveData.desconto)),
			  }
			: null;
	const leveByVariant = new Map((leveData?.itens ?? []).map((i) => [i.variante, i]));

	const items = cart.reduce((n, l) => n + l.quantity, 0);
	const subtotal = round2(cart.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0));
	// Economia das promoções do canal (já descontada no subtotal).
	const promoSavings = round2(
		cart.reduce((sum, l) => sum + (l.listPrice != null ? (l.listPrice - l.unitPrice) * l.quantity : 0), 0),
	);
	const afterLeve = round2(subtotal - (levePromo?.value ?? 0));
	const discountValue = parseMoney(discountInput);
	const discountInvalid = Number.isNaN(discountValue) || discountValue < 0 || discountValue > afterLeve;
	const discount = discountInvalid ? 0 : round2(discountValue);
	const afterDiscount = round2(afterLeve - discount);
	const approvalOk = discount === 0 || discountApproval?.valor === discount;
	const cashbackBalance = customer && cashback?.saldo ? Number(cashback.saldo) : 0;
	const cashbackUsed = useCashback ? round2(Math.min(cashbackBalance, afterDiscount)) : 0;
	const total = round2(afterDiscount - cashbackUsed);
	const cashbackEarned =
		customer && cashback?.ativo ? round2((total * cashbackPercent(total, cashback.faixas)) / 100) : 0;
	const sellerMissing = (sellers?.length ?? 0) > 0 && !sellerEmail;

	const resetSale = () => {
		setCart([]);
		setCustomer(null);
		setDiscountInput("");
		setDiscountApproval(null);
		setUseCashback(false);
		setDialog(null);
	};

	const operatorName = useMemo(
		() => [operator.firstName, operator.lastName].filter(Boolean).join(" ") || operator.email,
		[operator],
	);

	return (
		<div className="flex h-full flex-col">
			<header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-900 px-4 py-2 sm:px-6 xl:py-3">
				<div className="flex items-center gap-3">
					<span className="flex items-center gap-2">
						<BrandHorizontal className="h-6 w-auto" />
						<span className="rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] font-semibold tracking-widest text-neutral-400">
							PDV
						</span>
					</span>
					{channels.length > 1 ? (
						<select
							value={channel.slug}
							onChange={(e) => changeChannel(e.target.value)}
							aria-label="Loja"
							className="rounded-lg border-neutral-800 bg-neutral-950 py-1.5 pl-3 pr-8 text-sm text-neutral-200 focus:border-white focus:ring-white"
						>
							{channels.map((c) => (
								<option key={c.slug} value={c.slug}>
									{c.name}
								</option>
							))}
						</select>
					) : (
						<span className="text-sm text-neutral-400">{channel.name}</span>
					)}
				</div>
				<div className="flex items-center gap-4 text-sm">
					<span className="flex items-center gap-2 text-emerald-400">
						<span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> Caixa aberto
					</span>
					<span className="hidden text-neutral-400 sm:inline">{operatorName}</span>
					<button
						onClick={onLogout}
						className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-neutral-400 hover:bg-neutral-900 hover:text-white"
					>
						<LogOut className="h-4 w-4" /> Sair
					</button>
				</div>
			</header>

			<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 sm:p-4 lg:flex-row lg:overflow-hidden xl:gap-4 xl:p-6">
				<div className="flex min-h-[60vh] flex-1 flex-col lg:min-h-0">
					<ProductPanel key={channel.slug} channel={channel.slug} onAdd={addToCart} />
				</div>

				<aside className="flex w-full shrink-0 flex-col gap-3 lg:w-[350px] xl:w-[440px] xl:gap-4">
					{/* Cliente */}
					<section className="rounded-2xl border border-neutral-800 bg-neutral-950 p-3 xl:p-4">
						<div className="flex items-center justify-between gap-3">
							<div className="flex min-w-0 items-center gap-3">
								<div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-neutral-800 xl:h-10 xl:w-10">
									<User className="h-4 w-4 text-neutral-300 xl:h-5 xl:w-5" />
								</div>
								<div className="min-w-0">
									<p className="truncate font-medium">
										{customer ? customerName(customer) : "Consumidor final"}
									</p>
									<p className="truncate text-xs text-neutral-500">
										{customer
											? [
													customerCpf(customer) ? `CPF ${formatCpf(customerCpf(customer))}` : customer.email,
													customerPhone(customer) && formatPhone(customerPhone(customer)),
											  ]
													.filter(Boolean)
													.join(" · ")
											: "Sem cliente identificado"}
									</p>
								</div>
							</div>
							<div className="flex shrink-0 gap-1">
								{customer && (
									<button
										onClick={() => setCustomer(null)}
										className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-800 hover:text-white"
										aria-label="Remover cliente"
									>
										<X className="h-4 w-4" />
									</button>
								)}
								<button
									onClick={() => setDialog("customer")}
									className="flex items-center gap-1.5 rounded-lg border border-neutral-700 px-3 py-1.5 text-sm hover:border-neutral-400 xl:py-2"
								>
									<Search className="h-4 w-4" /> {customer ? "Trocar" : "Cliente"}
								</button>
							</div>
						</div>
						{customer && (
							<div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-black px-3 py-2 text-sm">
								<span className="flex min-w-0 items-center gap-2 text-neutral-300">
									<Gift className="h-4 w-4 shrink-0 text-emerald-400" />
									{cashbackError ? (
										<span className="truncate text-red-400">Cashback: {cashbackError}</span>
									) : cashback?.saldo == null ? (
										<span className="text-neutral-500">Consultando cashback…</span>
									) : (
										<span className="truncate">
											Cashback{" "}
											<strong className="tabular-nums text-white">{formatMoney(cashbackBalance)}</strong>
											{cashback.creditos?.[0] && (
												<span className="text-xs text-neutral-500">
													{" "}
													· vence em {cashback.creditos[0].dias} dias
												</span>
											)}
										</span>
									)}
								</span>
								{cashbackBalance > 0 && (
									<label className="flex shrink-0 cursor-pointer items-center gap-2 text-neutral-300">
										<input
											type="checkbox"
											checked={useCashback}
											onChange={(e) => setUseCashback(e.target.checked)}
											className="h-4 w-4 rounded border-neutral-600 bg-black text-emerald-500 focus:ring-emerald-500"
										/>
										Usar
									</label>
								)}
							</div>
						)}
					</section>

					{/* Vendedor */}
					<section className="rounded-2xl border border-neutral-800 bg-neutral-950 p-3 xl:p-4">
						<label className="flex items-center gap-3">
							<span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-neutral-800 xl:flex">
								<UserCheck className="h-5 w-5 text-neutral-300" />
							</span>
							<span className="min-w-0 flex-1">
								<span className="mb-1 block text-xs text-neutral-500 max-xl:sr-only">Vendedor</span>
								{sellersError ? (
									<span className="text-sm text-red-400">{sellersError}</span>
								) : (
									<select
										value={sellerEmail}
										onChange={(e) => setSellerEmail(e.target.value)}
										disabled={!sellers}
										className={`w-full rounded-lg bg-black py-1.5 pl-3 pr-8 text-sm text-neutral-100 focus:ring-white xl:py-2 ${
											sellerMissing ? "border-amber-500" : "border-neutral-800 focus:border-white"
										}`}
									>
										{!sellers ? (
											<option value="">Carregando…</option>
										) : sellers.length === 0 ? (
											<option value="">Nenhum vendedor cadastrado nesta loja</option>
										) : (
											<>
												<option value="">Vendedor: selecione…</option>
												{sellers.map((s) => (
													<option key={s.email} value={s.email}>
														{s.nome}
													</option>
												))}
											</>
										)}
									</select>
								)}
							</span>
						</label>
					</section>

					{/* Carrinho */}
					<section className="flex min-h-[160px] flex-1 flex-col rounded-2xl border border-neutral-800 bg-neutral-950 lg:min-h-0">
						<div className="flex items-center justify-between border-b border-neutral-800 px-4 py-2 xl:py-3">
							<h2 className="flex items-center gap-2 font-semibold">
								<ShoppingCart className="h-5 w-5" /> Carrinho
							</h2>
							{cart.length > 0 && (
								<button
									onClick={() => confirm("Limpar o carrinho?") && setCart([])}
									className="text-xs text-neutral-500 hover:text-red-400"
								>
									Limpar
								</button>
							)}
						</div>
						{cartNotice && <p className="bg-amber-950 px-4 py-2 text-xs text-amber-300">{cartNotice}</p>}
						{cart.length === 0 ? (
							<div className="flex flex-1 flex-col items-center justify-center gap-2 p-4 text-sm text-neutral-600 xl:p-6">
								<ShoppingCart className="h-8 w-8" />
								Nenhum item. Busque ou clique num produto.
							</div>
						) : (
							<ul className="min-h-0 flex-1 divide-y divide-neutral-900 overflow-y-auto">
								{cart.map((line) => (
									<li key={line.variantId} className="flex gap-3 px-3 py-2 xl:px-4 xl:py-3">
										<div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-neutral-900 xl:h-12 xl:w-12">
											{line.thumbnail ? (
												// eslint-disable-next-line @next/next/no-img-element
												<img src={line.thumbnail} alt="" className="h-full w-full object-cover" />
											) : (
												<Package className="h-5 w-5 text-neutral-700" />
											)}
										</div>
										<div className="min-w-0 flex-1">
											<p className="truncate text-sm font-medium">{line.productName}</p>
											<p className="truncate text-xs text-neutral-500">
												{[line.variantName, line.sku && `SKU ${line.sku}`].filter(Boolean).join(" · ")}
											</p>
											<div className="mt-1 flex items-center justify-between xl:mt-2">
												<div className="flex items-center rounded-lg border border-neutral-800">
													<button
														onClick={() => setQuantity(line.variantId, line.quantity - 1)}
														className="p-1.5 text-neutral-400 hover:text-white"
														aria-label="Diminuir"
													>
														<Minus className="h-3.5 w-3.5" />
													</button>
													<span className="w-8 text-center text-sm tabular-nums">{line.quantity}</span>
													<button
														onClick={() => setQuantity(line.variantId, line.quantity + 1)}
														className="p-1.5 text-neutral-400 hover:text-white"
														aria-label="Aumentar"
													>
														<Plus className="h-3.5 w-3.5" />
													</button>
												</div>
												<span className="text-right tabular-nums">
													{line.listPrice != null && (
														<span className="block text-[11px] text-neutral-500">
															<span className="mr-1 rounded bg-lime-400 px-1 font-bold text-black">
																-{Math.round((1 - line.unitPrice / line.listPrice) * 100)}%
															</span>
															<span className="line-through">
																{formatMoney(line.listPrice * line.quantity)}
															</span>
														</span>
													)}
													<span
														className={`text-sm font-semibold ${
															line.listPrice != null ? "text-lime-400" : ""
														}`}
													>
														{formatMoney(line.unitPrice * line.quantity)}
													</span>
													{leveByVariant.has(line.variantId) && (
														<span className="block text-[11px] text-lime-400">
															Leve junto − {formatMoney(Number(leveByVariant.get(line.variantId)!.desconto))}
														</span>
													)}
												</span>
											</div>
										</div>
										<button
											onClick={() => setQuantity(line.variantId, 0)}
											className="self-start p-1 text-neutral-600 hover:text-red-400"
											aria-label={`Remover ${line.productName}`}
										>
											<Trash2 className="h-4 w-4" />
										</button>
									</li>
								))}
							</ul>
						)}
					</section>

					{/* Resumo */}
					<section className="space-y-1.5 rounded-2xl border border-neutral-800 bg-neutral-950 p-3 xl:space-y-2 xl:p-4">
						<div className="flex justify-between text-sm text-neutral-400 max-xl:hidden">
							<span>Itens</span>
							<span className="tabular-nums">{items}</span>
						</div>
						<div className="flex justify-between text-sm text-neutral-400">
							<span>
								Subtotal
								<span className="xl:hidden">
									{" "}
									({items} {items === 1 ? "item" : "itens"})
								</span>
							</span>
							<span className="tabular-nums">{formatMoney(subtotal)}</span>
						</div>
						{promoSavings > 0 && (
							<div className="flex justify-between text-sm text-lime-400">
								<span>Economia com promoções</span>
								<span className="tabular-nums">{formatMoney(promoSavings)}</span>
							</div>
						)}
						{levePromo && (
							<div className="flex justify-between gap-3 text-sm text-lime-400">
								<span className="truncate">{levePromo.name}</span>
								<span className="shrink-0 tabular-nums">− {formatMoney(levePromo.value)}</span>
							</div>
						)}
						{!leveReady && <p className="text-xs text-neutral-500">Calculando promoções…</p>}
						{leveReady && leveJunto?.error && (
							<p className="text-xs text-amber-400">Promoção Leve junto indisponível: {leveJunto.error}</p>
						)}
						<div className="flex items-center justify-between gap-3 text-sm text-neutral-400">
							<label htmlFor="desconto">Desconto (R$)</label>
							<input
								id="desconto"
								inputMode="decimal"
								value={discountInput}
								onChange={(e) => setDiscountInput(e.target.value)}
								placeholder="0,00"
								className={`w-28 rounded-lg bg-black px-3 py-1.5 text-right tabular-nums text-neutral-100 placeholder:text-neutral-600 focus:ring-white ${
									discountInvalid && discountInput
										? "border-red-500"
										: "border-neutral-800 focus:border-white"
								}`}
							/>
						</div>
						{discount > 0 && (
							<p className={`text-right text-xs ${approvalOk ? "text-emerald-400" : "text-amber-400"}`}>
								{approvalOk
									? `Desconto autorizado por ${discountApproval?.nome ?? ""}`
									: "Desconto: pede a senha PDV de um gerente ao finalizar"}
							</p>
						)}
						{cashbackUsed > 0 && (
							<div className="flex justify-between text-sm text-emerald-400">
								<span>Cashback usado</span>
								<span className="tabular-nums">− {formatMoney(cashbackUsed)}</span>
							</div>
						)}
						<div className="flex items-baseline justify-between border-t border-neutral-800 pt-2 xl:pt-3">
							<span className="text-lg font-semibold">TOTAL</span>
							<span className="text-2xl font-bold tabular-nums xl:text-3xl">{formatMoney(total)}</span>
						</div>
						{cashbackEarned > 0 && cart.length > 0 && (
							<p className="flex items-center gap-1.5 text-xs text-emerald-400">
								<Gift className="h-3.5 w-3.5" /> Esta compra gera {formatMoney(cashbackEarned)} de cashback
								{cashback ? ` (válido por ${cashback.validade_dias} dias)` : ""}
							</p>
						)}
						{sellerMissing && cart.length > 0 && (
							<p className="text-xs text-amber-400">Selecione o vendedor para finalizar.</p>
						)}
						<button
							onClick={() => setDialog(approvalOk ? "payment" : "pin")}
							disabled={
								cart.length === 0 || (discountInvalid && !!discountInput) || sellerMissing || !leveReady
							}
							className="mt-1 w-full rounded-xl bg-emerald-500 px-4 py-3 text-lg font-bold tracking-wide text-black hover:bg-emerald-400 disabled:bg-neutral-800 disabled:text-neutral-500 xl:mt-2 xl:py-4"
						>
							FINALIZAR VENDA
						</button>
					</section>
				</aside>
			</div>

			{dialog === "customer" && (
				<CustomerDialog
					onClose={() => setDialog(null)}
					onSelect={(c) => {
						setCustomer(c);
						setDialog(null);
					}}
				/>
			)}
			{dialog === "pin" && (
				<PinDialog
					channelSlug={channel.slug}
					discount={discount}
					onClose={() => setDialog(null)}
					onApproved={(authorizer) => {
						setDiscountApproval({ ...authorizer, valor: discount });
						setDialog("payment");
					}}
				/>
			)}
			{dialog === "payment" && (
				<PaymentDialog
					total={total}
					cashbackEarned={cashbackEarned}
					cashbackDays={cashback?.validade_dias ?? null}
					customerCpf={customer ? customerCpf(customer) : ""}
					onClose={() => setDialog(null)}
					onNewSale={resetSale}
					onConfirm={async (payments, onStep) => {
						const result = await finalizeSale(client, {
							channelId: channel.id,
							channelSlug: channel.slug,
							customer,
							lines: cart,
							discount,
							discountApprovedBy: discount > 0 ? discountApproval : null,
							leveJunto: levePromo,
							cashback: cashbackUsed,
							sellerEmail: sellerEmail || null,
							payments,
							expectedTotal: total,
							onStep,
						});
						const address = storeAddress(channel.slug);
						const receipt = buildReceipt({
							storeName: channel.name,
							storeAddress: [
								[address.streetAddress1, address.streetAddress2].filter(Boolean).join(" - "),
								[address.city, address.countryArea].filter(Boolean).join(" - "),
								address.postalCode ? `CEP ${address.postalCode}` : "",
							].filter(Boolean),
							result,
							lines: cart,
							discount,
							discountApprovedBy: discount > 0 ? discountApproval?.nome ?? null : null,
							leveJunto: levePromo,
							cashback: cashbackUsed,
							payments,
							operator: [operator.firstName, operator.lastName].filter(Boolean).join(" ") || operator.email,
							seller: sellers?.find((s) => s.email === sellerEmail)?.nome ?? null,
							customer: customer
								? { name: customerName(customer), cpf: customerCpf(customer) || null }
								: null,
							cashbackEarned,
							cashbackDays: cashback?.validade_dias ?? null,
						});
						return { ...result, receipt };
					}}
				/>
			)}
		</div>
	);
}
