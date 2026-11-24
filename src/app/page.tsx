"use client";

import { useSaleorAuthContext } from "@saleor/auth-sdk/react";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PosScreen } from "@/pos/PosScreen";
import { usePosSession } from "@/pos/session";

export default function CaixaPage() {
	const router = useRouter();
	const session = usePosSession();
	const { signOut } = useSaleorAuthContext();

	useEffect(() => {
		if (session.status === "anonymous" || session.status === "forbidden") router.replace("/login");
	}, [session.status, router]);

	if (session.status === "ready") {
		return (
			<PosScreen
				operator={session.operator}
				channels={session.channels}
				onLogout={() => {
					signOut();
					router.replace("/login");
				}}
			/>
		);
	}

	if (session.status === "error") {
		return (
			<main className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
				<p className="text-red-400">{session.message}</p>
				<button
					onClick={session.reload}
					className="rounded-xl bg-white px-5 py-3 font-semibold text-black hover:bg-neutral-200"
				>
					Tentar novamente
				</button>
			</main>
		);
	}

	return (
		<main className="flex h-full items-center justify-center">
			<Loader2 className="h-8 w-8 animate-spin text-neutral-500" aria-label="Carregando" />
		</main>
	);
}
