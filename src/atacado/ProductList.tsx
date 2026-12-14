"use client";

import { Loader2, Package, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { useClient } from "urql";
import { query } from "@/pos/api";
import { formatMoney } from "@/pos/format";
import {
	AtacadoProductSearchDocument,
	type AtacadoProductFragment,
	type PosVariantFragment,
} from "@/gql/graphql";

export type AddVariant = (product: AtacadoProductFragment, variant: PosVariantFragment) => void;

export const variantPrice = (v: PosVariantFragment) => v.pricing?.price?.gross.amount ?? null;
const hasStock = (v: PosVariantFragment) => v.quantityAvailable == null || v.quantityAvailable > 0;

function storePriceLabel(product: AtacadoProductFragment) {
	const prices = (product.variants ?? []).map(variantPrice).filter((p): p is number => p != null);
	if (prices.length === 0) return "Sem preço";
	const min = Math.min(...prices);
	const max = Math.max(...prices);
	return min === max ? formatMoney(min) : `${formatMoney(min)} – ${formatMoney(max)}`;
}

/** Produtos em lista: um cartão por produto, foto grande e dados ao lado. */
export function ProductList({
	channel,
	onAdd,
	inCart,
}: {
	channel: string;
	onAdd: AddVariant;
	/** Quantidade já no carrinho por variante. */
	inCart: Record<string, number>;
}) {
	const client = useClient();
	const [term, setTerm] = useState("");
	const [products, setProducts] = useState<AtacadoProductFragment[]>([]);
	const [next, setNext] = useState<string | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const load = (search: string, after: string | null) =>
		query(client, AtacadoProductSearchDocument, { channel, search: search || null, after }).then((data) => ({
			items: data.products?.edges.map((e) => e.node) ?? [],
			next: data.products?.pageInfo.hasNextPage ? data.products.pageInfo.endCursor ?? null : null,
		}));

	useEffect(() => {
		let cancelled = false;
		const search = term.trim();
		const timer = setTimeout(
			() => {
				setLoading(true);
				load(search, null)
					.then((page) => {
						if (cancelled) return;
						setProducts(page.items);
						setNext(page.next);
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
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [term, channel, client]);

	const loadMore = () => {
		if (!next) return;
		setLoading(true);
		load(term.trim(), next)
			.then((page) => {
				setProducts((current) => [...current, ...page.items]);
				setNext(page.next);
			})
			.catch((e: Error) => setError(e.message))
			.finally(() => setLoading(false));
	};

	return (
		<section className="flex min-h-0 flex-1 flex-col gap-3">
			<div className="relative">
				<Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-neutral-400" />
				<input
					autoFocus
					value={term}
					onChange={(e) => setTerm(e.target.value)}
					placeholder="Buscar produto por nome ou SKU…"
					className="w-full rounded-2xl border-neutral-300 bg-white py-2.5 pl-12 pr-12 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-900 focus:ring-neutral-900 sm:py-3"
				/>
				{loading && (
					<Loader2 className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-neutral-400" />
				)}
			</div>
			{error && <p className="rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}

			<div className="min-h-0 flex-1 overflow-y-auto pr-1">
				{!loading && products.length === 0 && !error ? (
					<div className="flex h-full flex-col items-center justify-center gap-2 py-16 text-neutral-400">
						<Package className="h-10 w-10" />
						<p>{term ? "Nenhum produto encontrado." : "Nenhum produto disponível nesta loja."}</p>
					</div>
				) : (
					<ul className="space-y-3">
						{products.map((product) => {
							const variants = (product.variants ?? []).filter((v) => variantPrice(v) != null);
							return (
								<li
									key={product.id}
									className="flex gap-3 rounded-2xl border border-neutral-200 bg-white p-2.5 shadow-sm sm:gap-4 sm:p-3"
								>
									<div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-neutral-100 sm:h-40 sm:w-40 lg:h-48 lg:w-48">
										{product.thumbnail ? (
											// eslint-disable-next-line @next/next/no-img-element
											<img
												src={product.thumbnail.url}
												alt={product.thumbnail.alt ?? product.name}
												className="h-full w-full object-cover"
											/>
										) : (
											<Package className="h-12 w-12 text-neutral-300" />
										)}
									</div>
									<div className="flex min-w-0 flex-1 flex-col gap-1.5 py-0.5 sm:gap-2 sm:py-1">
										<h3 className="line-clamp-2 text-sm font-semibold leading-snug sm:text-lg">
											{product.name}
										</h3>
										<p className="text-xs text-neutral-500 sm:text-sm">
											{product.category?.name ?? "Sem categoria"}
										</p>
										<div>
											<p className="mb-1 text-xs font-medium uppercase tracking-wide text-neutral-400">
												Tamanho
											</p>
											{variants.length === 0 ? (
												<p className="text-sm text-neutral-400">Sem preço nesta loja</p>
											) : (
												<div className="flex flex-wrap gap-2">
													{variants.map((variant) => {
														const ok = hasStock(variant);
														const count = inCart[variant.id] ?? 0;
														return (
															<button
																key={variant.id}
																disabled={!ok}
																onClick={() => onAdd(product, variant)}
																title={
																	variant.quantityAvailable == null
																		? "Estoque não informado"
																		: `${variant.quantityAvailable} em estoque`
																}
																className={`relative min-w-[2.75rem] rounded-lg border px-2.5 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:border-neutral-200 disabled:text-neutral-300 disabled:line-through sm:px-3 ${
																	count > 0
																		? "border-neutral-900 bg-neutral-900 text-white"
																		: "border-neutral-300 hover:border-neutral-900"
																}`}
															>
																{variant.name || "Único"}
																{variant.quantityAvailable != null && ok && (
																	<span
																		className={`ml-1.5 text-xs ${
																			count > 0 ? "text-neutral-300" : "text-neutral-400"
																		}`}
																	>
																		({variant.quantityAvailable})
																	</span>
																)}
																{count > 0 && (
																	<span className="absolute -right-2 -top-2 rounded-full bg-emerald-500 px-1.5 text-[11px] font-bold text-white">
																		{count}
																	</span>
																)}
															</button>
														);
													})}
												</div>
											)}
										</div>
										<p className="mt-auto text-sm text-neutral-500">
											Valor loja{" "}
											<span className="font-semibold tabular-nums text-neutral-900">
												{storePriceLabel(product)}
											</span>
										</p>
									</div>
								</li>
							);
						})}
					</ul>
				)}
				{next && (
					<button
						onClick={loadMore}
						disabled={loading}
						className="mx-auto mt-4 block rounded-xl border border-neutral-300 px-5 py-2 text-sm font-medium hover:border-neutral-900 disabled:opacity-50"
					>
						Carregar mais produtos
					</button>
				)}
			</div>
		</section>
	);
}
