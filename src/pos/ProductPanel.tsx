"use client";

import { Loader2, Package, ScanBarcode, Search } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useClient } from "urql";
import { query } from "./api";
import { formatMoney } from "./format";
import { variantPromo } from "./promo";
import { Modal } from "./Modal";
import { findSkuByBarcode } from "./oriente";
import {
	PosProductSearchDocument,
	PosVariantBySkuDocument,
	type PosProductFragment,
	type PosVariantFragment,
} from "@/gql/graphql";

/** Retorna false quando a unidade não entrou (sem preço ou estoque máximo). */
export type AddToCart = (product: PosProductFragment, variant: PosVariantFragment) => boolean;

const variantPrice = (v: PosVariantFragment) => v.pricing?.price?.gross.amount ?? null;
const hasStock = (v: PosVariantFragment) => v.quantityAvailable == null || v.quantityAvailable > 0;
const sellable = (v: PosVariantFragment) => variantPrice(v) != null;

/** Maior desconto de promoção entre as variantes (para o selo do cartão). */
function productPromo(product: PosProductFragment) {
	const promos = (product.variants ?? []).map(variantPromo).filter((p): p is NonNullable<typeof p> => !!p);
	if (promos.length === 0) return null;
	const best = promos.reduce((a, b) => (b.percent > a.percent ? b : a));
	return { percent: best.percent, listMin: Math.min(...promos.map((p) => p.listPrice)) };
}

function priceLabel(product: PosProductFragment) {
	const prices = (product.variants ?? []).map(variantPrice).filter((p): p is number => p != null);
	if (prices.length === 0) return "Sem preço";
	const min = Math.min(...prices);
	const max = Math.max(...prices);
	return min === max ? formatMoney(min) : `${formatMoney(min)} – ${formatMoney(max)}`;
}

export function ProductPanel({ channel, onAdd }: { channel: string; onAdd: AddToCart }) {
	const client = useClient();
	const inputRef = useRef<HTMLInputElement>(null);
	const [term, setTerm] = useState("");
	const [products, setProducts] = useState<PosProductFragment[]>([]);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
	const [picking, setPicking] = useState<PosProductFragment | null>(null);

	useEffect(() => {
		let cancelled = false;
		const search = term.trim();
		const timer = setTimeout(
			() => {
				setLoading(true);
				query(client, PosProductSearchDocument, { channel, search: search || null })
					.then((data) => {
						if (cancelled) return;
						setProducts(data.products?.edges.map((e) => e.node) ?? []);
						setError(null);
					})
					.catch((e: Error) => !cancelled && setError(e.message))
					.finally(() => !cancelled && setLoading(false));
			},
			search ? 300 : 0,
		);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [term, channel, client]);

	const choose = (product: PosProductFragment) => {
		const variants = (product.variants ?? []).filter(sellable);
		if (variants.length === 1 && hasStock(variants[0])) {
			onAdd(product, variants[0]);
		} else {
			setPicking(product);
		}
	};

	// Enter: código de barras EAN-13 (leitor) ou SKU exato, e adiciona direto.
	// Cada leitura soma 1 unidade (ler de novo = 2 no carrinho).
	const onKeyDown = async (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key !== "Enter") return;
		// Valor do próprio campo: o leitor digita rápido e tecla Enter em seguida.
		const typed = event.currentTarget.value.trim();
		if (!typed) return;
		event.preventDefault();
		const isBarcode = /^\d{12,13}$/.test(typed);
		let sku = typed;
		if (isBarcode) {
			const found = await findSkuByBarcode(typed);
			if (!found) {
				setNotice({ text: `Código ${typed} não encontrado.`, ok: false });
				setTerm("");
				return;
			}
			sku = found;
		}
		try {
			const { productVariant } = await query(client, PosVariantBySkuDocument, { sku, channel });
			if (productVariant && sellable(productVariant)) {
				if (!hasStock(productVariant)) {
					setNotice({
						text: `${productVariant.product.name} (${productVariant.name}): sem estoque nesta loja.`,
						ok: false,
					});
					if (isBarcode) setTerm("");
					return;
				}
				const added = onAdd(productVariant.product, productVariant);
				setNotice(
					added
						? { text: `Adicionado: ${productVariant.product.name} (${productVariant.name})`, ok: true }
						: {
								text: `${productVariant.product.name} (${productVariant.name}): estoque máximo desta loja já está no carrinho.`,
								ok: false,
						  },
				);
				setTerm("");
				return;
			}
			if (isBarcode) {
				setNotice({ text: `Código ${typed}: produto sem preço nesta loja.`, ok: false });
				setTerm("");
				return;
			}
		} catch (e) {
			if (isBarcode) {
				setNotice({ text: `Erro ao ler o código: ${(e as Error).message}`, ok: false });
				return;
			}
			// SKU: segue com a busca normal
		}
		if (products.length === 1) {
			choose(products[0]);
			setTerm("");
		}
	};

	useEffect(() => {
		if (!notice) return;
		const t = setTimeout(() => setNotice(null), notice.ok ? 2500 : 5000);
		return () => clearTimeout(t);
	}, [notice]);

	return (
		<section className="flex min-h-0 flex-1 flex-col gap-3 xl:gap-4">
			<div className="relative">
				<Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-neutral-500" />
				<input
					ref={inputRef}
					autoFocus
					value={term}
					onChange={(e) => setTerm(e.target.value)}
					onKeyDown={onKeyDown}
					placeholder="Buscar por nome, SKU ou código de barras…"
					className="w-full rounded-2xl border-neutral-800 bg-neutral-950 py-2.5 pl-12 pr-12 text-base text-neutral-100 placeholder:text-neutral-600 focus:border-white focus:ring-white xl:py-4 xl:text-lg"
				/>
				{loading ? (
					<Loader2 className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-neutral-500" />
				) : (
					<ScanBarcode
						className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-neutral-600"
						aria-label="Leitor de código de barras: leia o código (ou digite o SKU) e tecle Enter"
					/>
				)}
			</div>

			{notice && (
				<p
					role="status"
					className={
						notice.ok
							? "rounded-xl bg-emerald-950 px-4 py-2 text-sm text-emerald-300"
							: "rounded-xl bg-amber-950 px-4 py-2 text-sm font-medium text-amber-200"
					}
				>
					{notice.text}
				</p>
			)}
			{error && <p className="rounded-xl bg-red-950 px-4 py-2 text-sm text-red-300">{error}</p>}

			<div className="min-h-0 flex-1 overflow-y-auto pr-1">
				{!loading && products.length === 0 && !error ? (
					<div className="flex h-full flex-col items-center justify-center gap-2 text-neutral-500">
						<Package className="h-10 w-10" />
						<p>{term ? "Nenhum produto encontrado." : "Nenhum produto disponível nesta loja."}</p>
					</div>
				) : (
					<ul className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-4 xl:gap-3 2xl:grid-cols-5">
						{products.map((product) => {
							const variants = (product.variants ?? []).filter(sellable);
							const available = variants.some(hasStock);
							const promo = productPromo(product);
							return (
								<li key={product.id}>
									<button
										onClick={() => choose(product)}
										disabled={variants.length === 0}
										className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-neutral-800 bg-neutral-950 text-left transition hover:border-neutral-500 disabled:cursor-not-allowed disabled:opacity-40"
									>
										<div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-neutral-900 xl:aspect-square">
											{promo && (
												<span className="absolute left-2 top-2 z-10 rounded-md bg-lime-400 px-1.5 py-0.5 text-xs font-bold text-black">
													-{promo.percent}%
												</span>
											)}
											{product.thumbnail ? (
												// eslint-disable-next-line @next/next/no-img-element
												<img
													src={product.thumbnail.url}
													alt={product.thumbnail.alt ?? product.name}
													className="h-full w-full object-cover"
												/>
											) : (
												<Package className="h-10 w-10 text-neutral-700" />
											)}
										</div>
										<div className="flex flex-1 flex-col gap-0.5 p-2 xl:gap-1 xl:p-3">
											<span className="line-clamp-2 text-xs font-medium leading-snug xl:text-sm">
												{product.name}
											</span>
											<span className="mt-auto">
												{promo && (
													<span className="block text-xs text-neutral-500 line-through">
														{formatMoney(promo.listMin)}
													</span>
												)}
												<span
													className={`text-sm font-semibold xl:text-base ${promo ? "text-lime-400" : ""}`}
												>
													{priceLabel(product)}
												</span>
											</span>
											<span
												className={`text-[11px] xl:text-xs ${
													available ? "text-neutral-500" : "text-amber-400"
												}`}
											>
												{available
													? variants.length > 1
														? `${variants.length} opções`
														: "Disponível"
													: "Sem estoque"}
											</span>
										</div>
									</button>
								</li>
							);
						})}
					</ul>
				)}
			</div>

			{picking && (
				<Modal title={picking.name} onClose={() => setPicking(null)}>
					<ul className="space-y-2">
						{(picking.variants ?? []).filter(sellable).map((variant) => {
							const promo = variantPromo(variant);
							const ok = hasStock(variant);
							return (
								<li key={variant.id}>
									<button
										disabled={!ok}
										onClick={() => {
											onAdd(picking, variant);
											setPicking(null);
											inputRef.current?.focus();
										}}
										className="flex w-full items-center justify-between gap-3 rounded-xl border border-neutral-800 px-4 py-3 text-left hover:border-neutral-500 disabled:opacity-40"
									>
										<span>
											<span className="block font-medium">{variant.name || "Padrão"}</span>
											<span className="text-xs text-neutral-500">
												{variant.sku ? `SKU ${variant.sku} · ` : ""}
												{variant.quantityAvailable == null
													? "estoque não informado"
													: `${variant.quantityAvailable} em estoque`}
											</span>
										</span>
										<span className="text-right">
											{promo && (
												<span className="block text-xs text-neutral-500 line-through">
													{formatMoney(promo.listPrice)}
												</span>
											)}
											<span className={`font-semibold ${promo ? "text-lime-400" : ""}`}>
												{formatMoney(variantPrice(variant) ?? 0)}
											</span>
										</span>
									</button>
								</li>
							);
						})}
					</ul>
				</Modal>
			)}
		</section>
	);
}
