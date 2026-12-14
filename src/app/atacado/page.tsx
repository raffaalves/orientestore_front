"use client";

import { useSaleorAuthContext } from "@saleor/auth-sdk/react";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { AtacadoScreen } from "@/atacado/AtacadoScreen";
import { usePosSession } from "@/pos/session";

export default function AtacadoPage() {
	const router = useRouter();
	const session = usePosSession("atacado");
	const { signOut } = useSaleorAuthContext();

	useEffect(() => {
		if (session.status === "anonymous" || session.status === "forbidden") router.replace("/atacado/login");
	}, [session.status, router]);

	if (session.status === "ready") {
		return (
			<AtacadoScreen
				operator={session.operator}
				channels={session.channels}
				onLogout={() => {
					signOut();
					router.replace("/atacado/login");
				}}
			/>
		);
	}

	if (session.status === "error") {
		return (
			<main className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
				<p className="text-red-600">{session.message}</p>
				<button
					onClick={session.reload}
					className="rounded-xl bg-neutral-900 px-5 py-3 font-semibold text-white hover:bg-neutral-700"
				>
					Tentar novamente
				</button>
			</main>
		);
	}

	return (
		<main className="flex h-full items-center justify-center">
			<Loader2 className="h-8 w-8 animate-spin text-neutral-400" aria-label="Carregando" />
		</main>
	);
}
