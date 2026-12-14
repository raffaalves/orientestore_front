import { type ReactNode } from "react";
import { type Metadata } from "next";

export const metadata: Metadata = {
	title: "Oriente Atacado",
	description: "Vendas de atacado Oriente.",
	robots: { index: false, follow: false },
};

/** Atacado: fundo branco, para não confundir com o PDV da loja (preto). */
export default function AtacadoLayout({ children }: { children: ReactNode }) {
	return <div className="fixed inset-0 overflow-auto bg-white text-neutral-900">{children}</div>;
}
