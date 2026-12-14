"use client";

import { useSaleorAuthContext } from "@saleor/auth-sdk/react";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { usePosSession } from "@/pos/session";
import { marcarLoginDoDia } from "@/ui/components/AuthProvider";

const inputClass =
	"w-full rounded-xl border-neutral-300 bg-white px-4 py-3 text-neutral-900 focus:border-neutral-900 focus:ring-neutral-900";

export default function AtacadoLoginPage() {
	const router = useRouter();
	const session = usePosSession("atacado");
	const { signIn, signOut } = useSaleorAuthContext();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (session.status === "ready") router.replace("/atacado");
	}, [session.status, router]);

	const onSubmit = async (event: FormEvent) => {
		event.preventDefault();
		setError(null);
		setSubmitting(true);
		try {
			const { data } = await signIn({ email: email.trim(), password });
			if ((data?.tokenCreate?.errors ?? []).length > 0) {
				setError("E-mail ou senha inválidos.");
				setPassword("");
			} else {
				marcarLoginDoDia();
			}
		} catch {
			setError("Não foi possível conectar ao servidor.");
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<main className="flex min-h-full items-center justify-center p-6">
			<div className="w-full max-w-sm">
				<div className="mb-8 flex flex-col items-center gap-4 text-center">
					<h1>
						{/* eslint-disable-next-line @next/next/no-img-element */}
						<img src="/brand/oriente-logo-black.png" alt="Oriente 东方" className="h-36 w-auto" />
					</h1>
					<p className="text-sm font-semibold uppercase tracking-widest text-neutral-500">Atacado</p>
				</div>

				{session.status === "forbidden" ? (
					<div className="space-y-4 rounded-2xl border border-neutral-200 p-6 shadow-sm">
						<p className="text-sm text-amber-700">{session.message}</p>
						<button
							type="button"
							onClick={() => signOut()}
							className="w-full rounded-xl border border-neutral-300 px-4 py-3 font-medium hover:bg-neutral-50"
						>
							Entrar com outro usuário
						</button>
					</div>
				) : (
					<form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-neutral-200 p-6 shadow-sm">
						<label className="block">
							<span className="mb-1 block text-sm text-neutral-600">E-mail</span>
							<input
								type="email"
								autoComplete="username"
								autoFocus
								required
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="mb-1 block text-sm text-neutral-600">Senha</span>
							<input
								type="password"
								autoComplete="current-password"
								required
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								className={inputClass}
							/>
						</label>
						{(error || session.status === "error") && (
							<p className="text-sm text-red-600" role="alert">
								{error ?? (session.status === "error" ? session.message : null)}
							</p>
						)}
						<button
							type="submit"
							disabled={submitting || session.status === "loading"}
							className="flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-900 px-4 py-3 font-semibold text-white hover:bg-neutral-700 disabled:opacity-50"
						>
							{submitting && <Loader2 className="h-4 w-4 animate-spin" />}
							Entrar
						</button>
					</form>
				)}
			</div>
		</main>
	);
}
