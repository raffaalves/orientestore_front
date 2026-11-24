import Link from "next/link";
import { ChevronDownIcon } from "lucide-react";
import { NavLink } from "./NavLink";
import { executeGraphQL } from "@/lib/graphql";
import { MenuGetBySlugDocument, type MenuItemFragment } from "@/gql/graphql";

/** Link e rótulo de um item de menu do Saleor (categoria, coleção, página ou URL). */
export function menuItemLink(item: MenuItemFragment): { href: string; label: string } | null {
	if (item.category) {
		return { href: `/categories/${item.category.slug}`, label: item.category.name };
	}
	if (item.collection) {
		return { href: `/collections/${item.collection.slug}`, label: item.collection.name };
	}
	if (item.page) {
		return { href: `/pages/${item.page.slug}`, label: item.page.title };
	}
	if (item.url) {
		return { href: item.url, label: item.name };
	}
	return null;
}

type Props = {
	/** No menu mobile as subcategorias aparecem listadas, sem dropdown. */
	variant?: "desktop" | "mobile";
};

export const NavLinks = async ({ variant = "desktop" }: Props) => {
	const navLinks = await executeGraphQL(MenuGetBySlugDocument, {
		variables: { slug: "navbar" },
		revalidate: 60 * 60,
	});

	return (
		<>
			<NavLink href="/products">Todos</NavLink>
			{navLinks.menu?.items?.map((item) => {
				const link = menuItemLink(item);
				if (!link) {
					return null;
				}
				const children = (item.children ?? [])
					.map((child) => ({ id: child.id, link: menuItemLink(child) }))
					.filter((child): child is { id: string; link: NonNullable<typeof child.link> } => !!child.link);

				if (children.length === 0) {
					return item.category || item.collection || item.page ? (
						<NavLink key={item.id} href={link.href}>
							{link.label}
						</NavLink>
					) : (
						<li key={item.id} className="inline-flex">
							<Link href={link.href} className="text-sm font-medium text-neutral-500 hover:text-neutral-700">
								{link.label}
							</Link>
						</li>
					);
				}

				if (variant === "mobile") {
					return (
						<li key={item.id}>
							<Link href={link.href} className="font-medium text-neutral-900">
								{link.label}
							</Link>
							<ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 pl-3">
								{children.map((child) => (
									<li key={child.id}>
										<Link href={child.link.href} className="text-sm text-neutral-500 hover:text-neutral-700">
											{child.link.label}
										</Link>
									</li>
								))}
							</ul>
						</li>
					);
				}

				return (
					<li key={item.id} className="group relative inline-flex">
						<Link
							href={link.href}
							className="inline-flex items-center gap-1 border-b-2 border-transparent pt-px text-sm font-medium text-neutral-500 hover:text-neutral-700 group-hover:text-neutral-700"
						>
							{link.label}
							<ChevronDownIcon className="h-4 w-4" aria-hidden="true" />
						</Link>
						<div className="invisible absolute left-0 top-full z-30 pt-2 opacity-0 transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
							<ul className="min-w-[12rem] rounded-md border border-neutral-200 bg-white p-2 shadow-lg">
								{children.map((child) => (
									<li key={child.id}>
										<Link
											href={child.link.href}
											className="block rounded px-3 py-2 text-sm text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
										>
											{child.link.label}
										</Link>
									</li>
								))}
								<li className="mt-1 border-t border-neutral-200 pt-1">
									<Link
										href={link.href}
										className="block rounded px-3 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-100"
									>
										Ver tudo em {link.label}
									</Link>
								</li>
							</ul>
						</div>
					</li>
				);
			})}
		</>
	);
};
