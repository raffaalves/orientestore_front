"use client";

import { useSaleorAuthContext } from "@saleor/auth-sdk/react";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { BrandLogo } from "@/pos/Brand";
import { usePosSession } from "@/pos/session";
import { marcarLoginDoDia } from "@/ui/components/AuthProvider";

export default function LoginPage() {
	const router = useRouter();
	const session = usePosSession();
	const { signIn, signOut } = useSaleorAuthContext();
	const [email, setEmail] = useState("");
	const [password, setPassword] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [submitting, setSubmitting] = useState(false);

	useEffect(() => {
		if (session.status === "ready") router.replace("/");
	}, [session.status, router]);

	const onSubmit = async (event: FormEvent) => {
		event.preventDefault();
		setError(null);
		setSubmitting(true);
		try {
			const { data } = await signIn({ email: email.trim(), password });
			const errors = data?.tokenCreate?.errors ?? [];
			if (errors.length > 0) {
				setError("E-mail ou senha inválidos.");
				setPassword("");
			} else {
				marcarLoginDoDia();
			}
			// Sucesso: o AuthProvider recria o cliente e a sessão é recarregada.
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
						<BrandLogo className="h-36 w-auto" />
					</h1>
					<p className="text-sm text-neutral-400">Frente de caixa · acesso da equipe</p>
				</div>

				{session.status === "forbidden" ? (
					<div className="space-y-4 rounded-2xl border border-neutral-800 bg-neutral-950 p-6">
						<p className="text-sm text-amber-300">{session.message}</p>
						<button
							type="button"
							onClick={() => signOut()}
							className="w-full rounded-xl border border-neutral-700 px-4 py-3 font-medium hover:bg-neutral-900"
						>
							Entrar com outro usuário
						</button>
					</div>
				) : (
					<form
						onSubmit={onSubmit}
						className="space-y-4 rounded-2xl border border-neutral-800 bg-neutral-950 p-6"
					>
						<label className="block">
							<span className="mb-1 block text-sm text-neutral-400">E-mail</span>
							<input
								type="email"
								autoComplete="username"
								autoFocus
								required
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								className="w-full rounded-xl border-neutral-700 bg-black px-4 py-3 text-neutral-100 placeholder:text-neutral-600 focus:border-white focus:ring-white"
							/>
						</label>
						<label className="block">
							<span className="mb-1 block text-sm text-neutral-400">Senha</span>
							<input
								type="password"
								autoComplete="current-password"
								required
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								className="w-full rounded-xl border-neutral-700 bg-black px-4 py-3 text-neutral-100 focus:border-white focus:ring-white"
							/>
						</label>
						{(error || session.status === "error") && (
							<p className="text-sm text-red-400" role="alert">
								{error ?? (session.status === "error" ? session.message : null)}
							</p>
						)}
						<button
							type="submit"
							disabled={submitting || session.status === "loading"}
							className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 font-semibold text-black hover:bg-neutral-200 disabled:opacity-50"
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
