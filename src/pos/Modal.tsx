"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect } from "react";

export function Modal({
	title,
	onClose,
	children,
	wide = false,
	size,
}: {
	title: string;
	onClose?: () => void;
	children: ReactNode;
	wide?: boolean;
	/** "xl": janela larga (finalização da venda). */
	size?: "xl";
}) {
	useEffect(() => {
		if (!onClose) return;
		const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [onClose]);

	return (
		<div
			className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
			onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-label={title}
				className={`flex max-h-[92vh] w-full flex-col rounded-2xl border border-neutral-700 bg-neutral-900 shadow-2xl shadow-black/60 ring-1 ring-white/5 ${
					size === "xl" ? "max-w-4xl" : wide ? "max-w-2xl" : "max-w-md"
				}`}
			>
				<header className="flex items-center justify-between border-b border-neutral-700/70 px-5 py-4">
					<h2 className="text-lg font-semibold">{title}</h2>
					{onClose && (
						<button
							onClick={onClose}
							className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-700 hover:text-white"
							aria-label="Fechar"
						>
							<X className="h-5 w-5" />
						</button>
					)}
				</header>
				<div className="overflow-y-auto p-5">{children}</div>
			</div>
		</div>
	);
}

export const inputClass =
	"w-full rounded-xl border-neutral-700 bg-black px-4 py-3 text-neutral-100 placeholder:text-neutral-600 focus:border-white focus:ring-white";
