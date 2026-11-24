import Link from "next/link";
import { MenuGetBySlugDocument, ProductListByCollectionDocument } from "@/gql/graphql";
import { executeGraphQL } from "@/lib/graphql";
import { ProductList } from "@/ui/components/ProductList";
import { menuItemLink } from "@/ui/components/nav/components/NavLinks";

export const metadata = {
	title: "Oriente",
	description: "Loja Oriente: calçados, roupas, acessórios e equipamentos esportivos.",
};

/** Coleção exibida na home; crie-a no Dashboard e publique no canal do e-commerce. */
const FEATURED_COLLECTION_SLUG = "featured-products";

export default async function Page() {
	const [featured, navbar] = await Promise.all([
		executeGraphQL(ProductListByCollectionDocument, {
			variables: { slug: FEATURED_COLLECTION_SLUG },
			revalidate: 60,
		}),
		executeGraphQL(MenuGetBySlugDocument, {
			variables: { slug: "navbar" },
			revalidate: 60 * 60,
		}),
	]);

	const products = featured.collection?.products?.edges.map(({ node: product }) => product) ?? [];
	const categories = (navbar.menu?.items ?? []).flatMap((item) => {
		const link = menuItemLink(item);
		return link ? [{ id: item.id, ...link }] : [];
	});

	return (
		<div>
			{categories.length > 0 && (
				<section className="mx-auto max-w-7xl p-8 pb-0">
					<h2 className="pb-6 text-xl font-semibold">Categorias</h2>
					<ul className="grid grid-cols-2 gap-4 md:grid-cols-4">
						{categories.map((category) => (
							<li key={category.id}>
								<Link
									href={category.href}
									className="flex h-24 items-center justify-center rounded-md border border-neutral-200 bg-white text-lg font-medium text-neutral-900 hover:border-neutral-400"
								>
									{category.label}
								</Link>
							</li>
						))}
					</ul>
				</section>
			)}
			<section className="mx-auto max-w-7xl p-8 pb-16">
				{products.length > 0 ? (
					<>
						<h2 className="pb-6 text-xl font-semibold">Destaques</h2>
						<ProductList products={products} />
					</>
				) : (
					<p className="text-neutral-500">
						Nenhum produto em destaque ainda.{" "}
						<Link href="/products" className="underline">
							Ver todos
						</Link>
					</p>
				)}
			</section>
		</div>
	);
}
