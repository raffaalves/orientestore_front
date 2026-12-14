"use client";

import { useCallback, useEffect, useState } from "react";
import { useClient } from "urql";
import { query } from "./api";
import { ATACADO_CHANNEL, ECOMMERCE_CHANNEL, REQUIRED_PERMISSIONS } from "./config";
import { PosMeDocument, type PosMeQuery } from "@/gql/graphql";

export type Operator = NonNullable<PosMeQuery["me"]>;
export type PosChannel = NonNullable<Operator["accessibleChannels"]>[number];

export type Session =
	| { status: "loading" }
	| { status: "anonymous" }
	| { status: "error"; message: string }
	| { status: "forbidden"; operator: Operator; message: string }
	| { status: "ready"; operator: Operator; channels: PosChannel[] };

/**
 * Usuário logado + checagem de acesso ao caixa. `mode` "atacado" libera só o
 * canal Atacado; "varejo" (padrão) as lojas, sem o atacado.
 */
export function usePosSession(mode: "varejo" | "atacado" = "varejo"): Session & { reload: () => void } {
	const client = useClient();
	const [session, setSession] = useState<Session>({ status: "loading" });
	const [nonce, setNonce] = useState(0);
	const reload = useCallback(() => setNonce((n) => n + 1), []);

	useEffect(() => {
		let cancelled = false;
		query(client, PosMeDocument, {})
			.then(({ me }) => {
				if (cancelled) return;
				if (!me) return setSession({ status: "anonymous" });
				const permissions = new Set((me.userPermissions ?? []).map((p) => p.code as string));
				const missing = REQUIRED_PERMISSIONS.filter((p) => !permissions.has(p));
				if (!me.isStaff || missing.length > 0) {
					return setSession({
						status: "forbidden",
						operator: me,
						message:
							"Este usuário não tem acesso ao caixa. Peça a um administrador para incluí-lo num grupo com as permissões de pedidos e clientes.",
					});
				}
				const active = (me.accessibleChannels ?? []).filter((c) => c.isActive);
				let channels: PosChannel[];
				if (mode === "atacado") {
					channels = active.filter((c) => c.slug === ATACADO_CHANNEL);
				} else {
					const retail = active.filter((c) => c.slug !== ATACADO_CHANNEL);
					const stores = retail.filter((c) => c.slug !== ECOMMERCE_CHANNEL);
					channels = stores.length > 0 ? stores : retail;
				}
				if (channels.length === 0) {
					return setSession({
						status: "forbidden",
						operator: me,
						message:
							mode === "atacado"
								? "Este usuário não tem acesso ao canal Atacado. Peça a um administrador para liberar o canal no grupo de permissões."
								: "Nenhuma loja liberada para este usuário.",
					});
				}
				setSession({ status: "ready", operator: me, channels });
			})
			.catch((error: Error) => {
				if (!cancelled) setSession({ status: "error", message: error.message });
			});
		return () => {
			cancelled = true;
		};
	}, [client, nonce, mode]);

	return { ...session, reload };
}
