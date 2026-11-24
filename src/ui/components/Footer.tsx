import Link from "next/link";
import { menuItemLink } from "./nav/components/NavLinks";
import { MenuGetBySlugDocument } from "@/gql/graphql";
import { executeGraphQL } from "@/lib/graphql";

export async function Footer() {
	const footerLinks = await executeGraphQL(MenuGetBySlugDocument, {
		variables: { slug: "footer" },
		revalidate: 60 * 60,
	});
	const currentYear = new Date().getFullYear();

	return (
		<footer className="border-neutral-300 bg-neutral-50">
			<div className="mx-auto max-w-7xl px-4 lg:px-8">
				<div className="grid grid-cols-2 gap-8 py-16 md:grid-cols-4">
					{footerLinks.menu?.items?.map((item) => {
						const link = menuItemLink(item);
						return (
							<div key={item.id}>
								<h3 className="text-sm font-semibold text-neutral-900">
									{link ? <Link href={link.href}>{link.label}</Link> : item.name}
								</h3>
								<ul className="mt-4 space-y-4 [&>li]:text-neutral-500">
									{item.children?.map((child) => {
										const childLink = menuItemLink(child);
										if (!childLink) {
											return null;
										}
										return (
											<li key={child.id} className="text-sm">
												<Link href={childLink.href}>{childLink.label}</Link>
											</li>
										);
									})}
								</ul>
							</div>
						);
					})}
				</div>

				<div className="flex flex-col justify-between border-t border-neutral-200 py-10 sm:flex-row">
					<p className="text-sm text-neutral-500">Copyright &copy; {currentYear} Oriente</p>
					<p className="text-sm text-neutral-500">Powered by Saleor</p>
				</div>
			</div>
		</footer>
	);
}
