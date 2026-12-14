import { type PosVariantFragment } from "@/gql/graphql";

/**
 * Promoção de catálogo do canal (Dashboard › Descontos › Promoções) em uma
 * variante: o preço já vem com desconto; aqui o preço de tabela e o % para
 * mostrar no PDV. O Saleor aplica o mesmo desconto no pedido.
 */
export function variantPromo(v: PosVariantFragment): { listPrice: number; percent: number } | null {
	const price = v.pricing?.price?.gross.amount;
	const listPrice = v.pricing?.priceUndiscounted?.gross.amount;
	if (!v.pricing?.onSale || price == null || listPrice == null || listPrice <= price) return null;
	return { listPrice, percent: Math.round((1 - price / listPrice) * 100) };
}
