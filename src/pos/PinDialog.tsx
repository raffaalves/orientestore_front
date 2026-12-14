"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { Modal } from "./Modal";
import { formatMoney } from "./format";
import { authorizeDiscount, type Authorizer } from "./oriente";

/**
 * Senha PDV: desconto manual na finalização precisa da senha numérica de um
 * gerente ou administrador com acesso à loja (Dashboard › perfil do membro).
 * Promoções e cashback não passam por aqui.
 */
export function PinDialog({
	channelSlug,
	discount,
	onClose,
	onApproved,
}: {
	channelSlug: string;
	discount: number;
	onClose: () => void;
	onApproved: (authorizer: Authorizer) => void;
}) {
	const [pin, setPin] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const submit = async (e: FormEvent) => {
		e.preventDefault();
		if (!/^\d{4,6}$/.test(pin)) return setError("A senha PDV tem de 4 a 6 números.");
		setBusy(true);
		setError(null);
		try {
			onApproved(await authorizeDiscount(channelSlug, pin, discount));
		} catch (err) {
			setError((err as Error).message);
			setPin("");
		} finally {
			setBusy(false);
		}
	};

	return (
		<Modal title="Autorizar desconto" onClose={busy ? undefined : onClose}>
			<form onSubmit={submit} className="space-y-4">
				<p className="text-sm text-neutral-400">
					Desconto de <strong className="text-white">{formatMoney(discount)}</strong> nesta venda. Um gerente
					ou administrador precisa digitar a <strong className="text-white">senha PDV</strong>.
				</p>
				<label className="block">
					<span className="mb-1 flex items-center gap-2 text-sm text-neutral-300">
						<KeyRound className="h-4 w-4" /> Senha PDV
					</span>
					<input
						autoFocus
						type="password"
						inputMode="numeric"
						autoComplete="off"
						maxLength={6}
						value={pin}
						onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
						className="w-full rounded-xl border-neutral-700 bg-black px-4 py-3 text-center text-2xl tracking-[0.5em] text-white focus:border-white focus:ring-white"
						aria-describedby="pin-erro"
					/>
				</label>
				{error && (
					<p id="pin-erro" role="alert" className="rounded-lg bg-red-950 px-3 py-2 text-sm text-red-300">
						{error}
					</p>
				)}
				<div className="flex gap-2">
					<button
						type="button"
						onClick={onClose}
						disabled={busy}
						className="flex-1 rounded-xl border border-neutral-700 px-4 py-3 text-sm hover:border-neutral-400 disabled:opacity-50"
					>
						Cancelar
					</button>
					<button
						type="submit"
						disabled={busy || pin.length < 4}
						className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 font-semibold text-black hover:bg-emerald-400 disabled:bg-neutral-800 disabled:text-neutral-500"
					>
						{busy && <Loader2 className="h-4 w-4 animate-spin" />} Autorizar
					</button>
				</div>
			</form>
		</Modal>
	);
}
