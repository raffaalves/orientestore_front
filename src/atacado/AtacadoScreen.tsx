"use client";

import { LogOut, Minus, Package, Plus, Search, ShoppingCart, Trash2, User, UserCheck, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useClient } from "urql";
import { FinalizeDialog } from "./FinalizeDialog";
import { ProductList, variantPrice, type AddVariant } from "./ProductList";
import { type WholesalePdf } from "./pdf";
import { deliveryLabel, finalizeWholesale, type WholesaleLine } from "./sale";
import { CustomerDialog, customerDocument, customerName, customerPhone } from "@/pos/CustomerDialog";
import { paymentLabel, storeAddress } from "@/pos/config";
import { formatMoney, formatPhone, parseMoney, round2 } from "@/pos/format";
import { fetchSellers, syncWholesaleProducts, type Seller } from "@/pos/oriente";
import { type Operator, type PosChannel } from "@/pos/session";
import { type PosCustomerFragment } from "@/gql/graphql";

const CHANNEL_KEY = "oriente-atacado:canal";

/** Linha do carrinho com os campos editáveis como texto (valor e quantidade). */
type Line = WholesaleLine & { priceText: string };

const lineValid = (l: Line) => {
	const price = parseMoney(l.priceText);
	return !Number.isNaN(price) && price > 0;
};

export function AtacadoScreen({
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
	const [cart, setCart] = useState<Line[]>([]);
	const [customer, setCustomer] = useState<PosCustomerFragment | null>(null);
	const [sellers, setSellers] = useState<Seller[] | null>(null);
	const [sellerEmail, setSellerEmail] = useState("");
	const [dialog, setDialog] = useState<"customer" | "finalize" | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [cartOpen, setCartOpen] = useState(false);
	// Aviso rápido no tablet/celular ao adicionar (o carrinho fica na gaveta).
	const [added, setAdded] = useState<string | null>(null);
	// Produtos novos do varejo entram no canal Atacado ao abrir o PDV; depois
	// da sincronização a lista recarrega (se algo mudou).
	const [syncRound, setSyncRound] = useState(0);

	useEffect(() => {
		syncWholesaleProducts()
			.then((r) => r.produtos + r.variantes > 0 && setSyncRound((n) => n + 1))
			.catch(() => undefined);
	}, []);

	const channel = channels.find((c) => c.slug === channelSlug) ?? channels[0];

	useEffect(() => {
		try {
			const saved = localStorage.getItem(CHANNEL_KEY);
			if (saved && channels.some((c) => c.slug === saved)) setChannelSlug(saved);
		} catch {
			/* armazenamento indisponível */
		}
	}, [channels]);

	// Vendedor é opcional no atacado: lista da loja, sem pré-seleção obrigatória.
	useEffect(() => {
		let cancelled = false;
		setSellers(null);
		fetchSellers(channel.slug)
			.then((list) => {
				if (cancelled) return;
				setSellers(list);
				setSellerEmail((current) => (list.some((s) => s.email === current) ? current : ""));
			})
			.catch(() => !cancelled && setSellers([]));
		return () => {
			cancelled = true;
		};
	}, [channel.slug]);

	useEffect(() => {
		if (!added) return;
		const t = setTimeout(() => setAdded(null), 2500);
		return () => clearTimeout(t);
	}, [added]);

	useEffect(() => {
		if (!notice) return;
		const t = setTimeout(() => setNotice(null), 3000);
		return () => clearTimeout(t);
	}, [notice]);

	const changeChannel = (slug: string) => {
		if (cart.length > 0 && !confirm("Trocar de loja limpa o carrinho atual. Continuar?")) return;
		setCart([]);
		setChannelSlug(slug);
		try {
			localStorage.setItem(CHANNEL_KEY, slug);
		} catch {
			/* ignora */
		}
	};

	const addVariant: AddVariant = (product, variant) => {
		const price = variantPrice(variant);
		if (price == null) return;
		setAdded(`Adicionado: ${product.name}${variant.name ? ` (${variant.name})` : ""}`);
		setCart((lines) => {
			const existing = lines.find((l) => l.variantId === variant.id);
			const max = variant.quantityAvailable ?? null;
			if (existing) {
				if (max != null && existing.quantity >= max) {
					setNotice(`Estoque máximo de ${product.name} (${variant.name}): ${max}`);
					return lines;
				}
				return lines.map((l) => (l === existing ? { ...l, quantity: l.quantity + 1, maxQuantity: max } : l));
			}
			return [
				...lines,
				{
					variantId: variant.id,
					productName: product.name,
					variantName: variant.name,
					sku: variant.sku ?? null,
					category: product.category?.name ?? null,
					storePrice: price,
					unitPrice: price,
					priceText: price.toFixed(2).replace(".", ","),
					quantity: 1,
					maxQuantity: max,
					thumbnail: product.thumbnail?.url ?? null,
				},
			];
		});
	};

	const update = (variantId: string, change: Partial<Line>) =>
		setCart((lines) => lines.map((l) => (l.variantId === variantId ? { ...l, ...change } : l)));

	const setQuantity = (line: Line, quantity: number) => {
		if (!Number.isFinite(quantity)) return;
		if (quantity <= 0) return setCart((lines) => lines.filter((l) => l.variantId !== line.variantId));
		if (line.maxQuantity != null && quantity > line.maxQuantity) {
			setNotice(`Estoque máximo de ${line.productName} (${line.variantName}): ${line.maxQuantity}`);
			quantity = line.maxQuantity;
		}
		update(line.variantId, { quantity: Math.floor(quantity) });
	};

	const lines: WholesaleLine[] = cart.map((l) => ({ ...l, unitPrice: round2(parseMoney(l.priceText) || 0) }));
	const inCart = useMemo(() => Object.fromEntries(cart.map((l) => [l.variantId, l.quantity])), [cart]);
	const items = cart.reduce((n, l) => n + l.quantity, 0);
	const subtotal = round2(lines.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0));
	const storeTotal = round2(lines.reduce((sum, l) => sum + l.storePrice * l.quantity, 0));
	const invalidLines = cart.some((l) => !lineValid(l));

	const operatorName = [operator.firstName, operator.lastName].filter(Boolean).join(" ") || operator.email;

	const toast = notice ?? added;

	const resetSale = () => {
		setCartOpen(false);
		setCart([]);
		setCustomer(null);
		setDialog(null);
	};

	const cartPanel = (
		<>
			<section
				className={`flex items-center justify-between gap-3 rounded-2xl border p-3 ${
					customer || cart.length === 0 ? "border-neutral-200" : "border-amber-500"
				}`}
			>
				<div className="flex min-w-0 items-center gap-3">
					<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-100">
						<User className="h-4 w-4 text-neutral-600" />
					</span>
					<div className="min-w-0">
						<p className="truncate font-medium">
							{customer ? customerName(customer) : "Cliente (obrigatório)"}
						</p>
						<p className="truncate text-xs text-neutral-500">
							{customer ? customerDocument(customer) || customer.email : "Nenhum cliente selecionado"}
						</p>
					</div>
				</div>
				<div className="flex shrink-0 gap-1">
					{customer && (
						<button
							onClick={() => setCustomer(null)}
							className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900"
							aria-label="Remover cliente"
						>
							<X className="h-4 w-4" />
						</button>
					)}
					<button
						onClick={() => setDialog("customer")}
						className="flex items-center gap-1.5 rounded-lg border border-neutral-300 px-3 py-1.5 text-sm hover:border-neutral-900"
					>
						<Search className="h-4 w-4" /> {customer ? "Trocar" : "Buscar"}
					</button>
				</div>
			</section>

			{/* Vendedor (opcional) */}
			<section className="rounded-2xl border border-neutral-200 p-3">
				<label className="flex items-center gap-3">
					<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-100">
						<UserCheck className="h-4 w-4 text-neutral-600" />
					</span>
					<span className="min-w-0 flex-1">
						<span className="sr-only">Vendedor (opcional)</span>
						<select
							value={sellerEmail}
							onChange={(e) => setSellerEmail(e.target.value)}
							disabled={!sellers}
							className="w-full rounded-lg border-neutral-300 py-2 pl-3 pr-8 text-sm focus:border-neutral-900 focus:ring-neutral-900"
						>
							<option value="">{sellers ? "Vendedor: nenhum" : "Carregando vendedores…"}</option>
							{sellers?.map((s) => (
								<option key={s.email} value={s.email}>
									{s.nome}
								</option>
							))}
						</select>
					</span>
				</label>
			</section>

			<section className="flex min-h-[200px] flex-1 flex-col rounded-2xl border border-neutral-200 xl:min-h-0">
				<div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
					<h2 className="flex items-center gap-2 font-semibold">
						<ShoppingCart className="h-5 w-5" /> Pedido
					</h2>
					{cart.length > 0 && (
						<button
							onClick={() => confirm("Limpar o pedido?") && setCart([])}
							className="text-xs text-neutral-500 hover:text-red-600"
						>
							Limpar
						</button>
					)}
				</div>
				{notice && <p className="bg-amber-50 px-4 py-2 text-xs text-amber-800">{notice}</p>}
				{cart.length === 0 ? (
					<div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-sm text-neutral-400">
						<ShoppingCart className="h-8 w-8" />
						Clique num tamanho para adicionar.
					</div>
				) : (
					<ul className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
						{cart.map((line) => {
							const price = parseMoney(line.priceText);
							const valid = lineValid(line);
							return (
								<li key={line.variantId} className="flex gap-3 rounded-xl border border-neutral-200 p-3">
									<div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-neutral-100">
										{line.thumbnail ? (
											// eslint-disable-next-line @next/next/no-img-element
											<img src={line.thumbnail} alt="" className="h-full w-full object-cover" />
										) : (
											<Package className="h-6 w-6 text-neutral-300" />
										)}
									</div>
									<div className="min-w-0 flex-1">
										<div className="flex items-start justify-between gap-2">
											<div className="min-w-0">
												<p className="truncate text-sm font-medium">{line.productName}</p>
												<p className="truncate text-xs text-neutral-500">
													{[
														line.variantName && `Tam. ${line.variantName}`,
														`Loja ${formatMoney(line.storePrice)}`,
													]
														.filter(Boolean)
														.join(" · ")}
												</p>
											</div>
											<button
												onClick={() => setQuantity(line, 0)}
												className="p-1 text-neutral-400 hover:text-red-600"
												aria-label={`Remover ${line.productName}`}
											>
												<Trash2 className="h-4 w-4" />
											</button>
										</div>
										<div className="mt-2 flex items-end gap-2">
											<label className="w-28">
												<span className="block text-[11px] text-neutral-500">Valor</span>
												<input
													inputMode="decimal"
													value={line.priceText}
													onChange={(e) => update(line.variantId, { priceText: e.target.value })}
													onFocus={(e) => e.target.select()}
													className={`w-full rounded-lg px-2 py-1.5 text-right text-sm tabular-nums focus:ring-neutral-900 ${
														valid ? "border-neutral-300 focus:border-neutral-900" : "border-red-500"
													}`}
												/>
											</label>
											<div>
												<span className="block text-[11px] text-neutral-500">Qtde</span>
												<div className="flex items-center rounded-lg border border-neutral-300">
													<button
														onClick={() => setQuantity(line, line.quantity - 1)}
														className="p-1.5 text-neutral-500 hover:text-neutral-900"
														aria-label="Diminuir"
													>
														<Minus className="h-3.5 w-3.5" />
													</button>
													<input
														inputMode="numeric"
														value={line.quantity}
														onChange={(e) => {
															const n = Number(e.target.value.replace(/\D/g, ""));
															if (n > 0) setQuantity(line, n);
														}}
														onFocus={(e) => e.target.select()}
														className="w-12 border-0 p-0 text-center text-sm tabular-nums focus:ring-0"
														aria-label="Quantidade"
													/>
													<button
														onClick={() => setQuantity(line, line.quantity + 1)}
														className="p-1.5 text-neutral-500 hover:text-neutral-900"
														aria-label="Aumentar"
													>
														<Plus className="h-3.5 w-3.5" />
													</button>
												</div>
											</div>
											<div className="ml-auto text-right">
												<span className="block text-[11px] text-neutral-500">Total</span>
												<span className="text-sm font-semibold tabular-nums">
													{valid ? formatMoney(round2(price * line.quantity)) : "—"}
												</span>
											</div>
										</div>
									</div>
								</li>
							);
						})}
					</ul>
				)}
			</section>

			<section className="space-y-1.5 rounded-2xl border border-neutral-200 p-4">
				<div className="flex justify-between text-sm text-neutral-500">
					<span>
						{items} {items === 1 ? "peça" : "peças"} · valor loja
					</span>
					<span className="tabular-nums">{formatMoney(storeTotal)}</span>
				</div>
				{storeTotal > subtotal && (
					<div className="flex justify-between text-sm text-emerald-700">
						<span>Desconto atacado</span>
						<span className="tabular-nums">− {formatMoney(round2(storeTotal - subtotal))}</span>
					</div>
				)}
				<div className="flex items-baseline justify-between border-t border-neutral-200 pt-2">
					<span className="text-lg font-semibold">TOTAL</span>
					<span className="text-3xl font-bold tabular-nums">{formatMoney(subtotal)}</span>
				</div>
				<p className="text-xs text-neutral-500">Frete e entrega são definidos ao finalizar.</p>
				{invalidLines && <p className="text-xs text-red-600">Corrija os valores em vermelho.</p>}
				{!customer && cart.length > 0 && (
					<p className="text-xs text-amber-700">Selecione o cliente para finalizar.</p>
				)}
				<button
					onClick={() => setDialog("finalize")}
					disabled={cart.length === 0 || invalidLines || !customer}
					className="mt-1 w-full rounded-xl bg-emerald-600 px-4 py-4 text-lg font-bold tracking-wide text-white hover:bg-emerald-500 disabled:bg-neutral-200 disabled:text-neutral-400"
				>
					FINALIZAR VENDA
				</button>
			</section>
		</>
	);

	return (
		<div className="flex h-full flex-col">
			<header className="flex items-center justify-between gap-3 border-b border-neutral-200 px-3 py-2 sm:px-6">
				<div className="flex min-w-0 items-center gap-2 sm:gap-3">
					{/* eslint-disable-next-line @next/next/no-img-element */}
					<img src="/brand/oriente-horizontal-black.png" alt="Oriente" className="h-5 w-auto sm:h-6" />
					<span className="rounded bg-neutral-900 px-1.5 py-0.5 text-[10px] font-bold tracking-widest text-white">
						ATACADO
					</span>
					{channels.length > 1 ? (
						<select
							value={channel.slug}
							onChange={(e) => changeChannel(e.target.value)}
							aria-label="Estoque da loja"
							className="rounded-lg border-neutral-300 py-1.5 pl-3 pr-8 text-sm focus:border-neutral-900 focus:ring-neutral-900"
						>
							{channels.map((c) => (
								<option key={c.slug} value={c.slug}>
									{c.name}
								</option>
							))}
						</select>
					) : (
						<span className="text-sm text-neutral-500">{channel.name}</span>
					)}
				</div>
				<div className="flex items-center gap-2 text-sm sm:gap-4">
					<span className="hidden text-neutral-500 md:inline">{operatorName}</span>
					<button
						onClick={onLogout}
						className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
						aria-label="Sair"
					>
						<LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Sair</span>
					</button>
					<button
						onClick={() => setCartOpen(true)}
						className="relative flex items-center gap-2 rounded-xl bg-neutral-900 px-3 py-2 font-semibold text-white hover:bg-neutral-700 xl:hidden"
						aria-label={`Abrir pedido (${items} ${items === 1 ? "peça" : "peças"})`}
					>
						<ShoppingCart className="h-5 w-5" />
						<span className="hidden tabular-nums sm:inline">{formatMoney(subtotal)}</span>
						{items > 0 && (
							<span className="absolute -right-2 -top-2 min-w-[1.25rem] rounded-full bg-emerald-500 px-1.5 text-center text-xs font-bold leading-5 text-white">
								{items}
							</span>
						)}
					</button>
				</div>
			</header>

			<div className="flex min-h-0 flex-1 gap-4 overflow-hidden p-3 sm:p-4 xl:p-6">
				{/* Produtos */}
				<div className="flex min-h-0 flex-1 flex-col gap-3">
					<ProductList
						key={`${channel.slug}-${syncRound}`}
						channel={channel.slug}
						onAdd={addVariant}
						inCart={inCart}
					/>
				</div>

				{/* Computador: cliente, vendedor e pedido ao lado dos produtos */}
				<aside className="hidden w-[460px] shrink-0 flex-col gap-3 xl:flex 2xl:w-[520px]">{cartPanel}</aside>
			</div>

			{/* Tablet e celular: carrinho em gaveta, aberto pelo ícone do topo */}
			{cartOpen && (
				<div className="fixed inset-0 z-40 xl:hidden" role="dialog" aria-modal="true" aria-label="Pedido">
					<div className="absolute inset-0 bg-neutral-900/40" onClick={() => setCartOpen(false)} />
					<div className="absolute inset-y-0 right-0 flex w-full flex-col bg-white shadow-2xl sm:w-[460px]">
						<div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
							<h2 className="flex items-center gap-2 text-lg font-semibold">
								<ShoppingCart className="h-5 w-5" /> Pedido
							</h2>
							<button
								onClick={() => setCartOpen(false)}
								className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
								aria-label="Fechar carrinho"
							>
								<X className="h-5 w-5" />
							</button>
						</div>
						<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">{cartPanel}</div>
					</div>
				</div>
			)}

			{/* Tablet e celular: aviso de item adicionado (o carrinho fica fechado) */}
			{toast && !cartOpen && (
				<div className="fixed inset-x-3 bottom-3 z-30 flex items-center justify-between gap-3 rounded-xl bg-neutral-900 px-4 py-3 text-sm text-white shadow-lg sm:left-auto sm:right-4 sm:w-96 xl:hidden">
					<span className="min-w-0 truncate">{toast}</span>
					<button onClick={() => setCartOpen(true)} className="shrink-0 font-semibold underline">
						Ver pedido
					</button>
				</div>
			)}

			{dialog === "customer" && (
				// Diálogo do PDV (tema escuro) convertido para claro em globals.css.
				<div className="tema-claro">
					<CustomerDialog
						allowCnpj
						onClose={() => setDialog(null)}
						onSelect={(c) => {
							setCustomer(c);
							setDialog(null);
						}}
					/>
				</div>
			)}
			{dialog === "finalize" && (
				<FinalizeDialog
					subtotal={subtotal}
					onClose={() => setDialog(null)}
					onNewSale={resetSale}
					onConfirm={async (data, onStep) => {
						const result = await finalizeWholesale(client, {
							channelId: channel.id,
							channelSlug: channel.slug,
							customer,
							lines,
							sellerEmail: sellerEmail || null,
							shipping: data.shipping,
							delivery: data.delivery,
							notes: data.notes,
							payment: data.payment,
							expectedTotal: data.total,
							onStep,
						});
						const address = storeAddress(channel.slug);
						const installments = data.payment.method.tipo === "credito" ? data.payment.installments : 1;
						const pdf: WholesalePdf = {
							store: {
								name: channel.name,
								address: [
									// Sem endereço cadastrado para o canal: só cidade/CEP.
									[address.streetAddress1, address.streetAddress2]
										.filter((part) => part && part !== "Loja física")
										.join(" - "),
									[address.city, address.countryArea].filter(Boolean).join(" - "),
									address.postalCode ? `CEP ${address.postalCode}` : "",
								].filter(Boolean),
							},
							orderNumber: result.number,
							date: new Date().toISOString(),
							seller:
								sellers?.find((s) => s.email === sellerEmail)?.nome ||
								[operator.firstName, operator.lastName].filter(Boolean).join(" ") ||
								operator.email,
							customer: {
								name: customer ? customerName(customer) : "",
								document: customer ? customerDocument(customer) : "",
								phone: customer && customerPhone(customer) ? formatPhone(customerPhone(customer)) : "",
								email: customer && !customer.email.endsWith("@sem-email.oriente.local") ? customer.email : "",
							},
							lines: lines.map((l) => ({
								name: [l.productName, l.variantName].filter(Boolean).join(" · "),
								sku: l.sku,
								quantity: l.quantity,
								unitPrice: l.unitPrice,
								total: round2(l.unitPrice * l.quantity),
							})),
							subtotal,
							shipping: data.shipping,
							total: result.total,
							payment: {
								label: paymentLabel(data.payment),
								installments,
								installmentValue: installments > 1 ? round2(result.total / installments) : null,
							},
							delivery: deliveryLabel(data.delivery),
							notes: data.notes.trim(),
						};
						return { ...result, pdf };
					}}
				/>
			)}
		</div>
	);
}
