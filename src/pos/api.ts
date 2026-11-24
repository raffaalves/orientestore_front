import { type Client, type CombinedError } from "urql";
import { type TypedDocumentString } from "@/gql/graphql";

type MutationError = { field?: string | null; message?: string | null; code?: string };

function describe(error: CombinedError): string {
	if (error.networkError) return "Sem conexão com o servidor. Verifique a rede e tente novamente.";
	const messages = error.graphQLErrors.map((e) => {
		if (
			e.extensions?.exception &&
			(e.extensions.exception as { code?: string }).code === "PermissionDenied"
		) {
			return "Seu usuário não tem permissão para esta operação.";
		}
		return e.message;
	});
	return messages.join("\n") || error.message;
}

export async function query<R, V extends object>(
	client: Client,
	document: TypedDocumentString<R, V>,
	variables: V,
): Promise<R> {
	const result = await client
		.query<R, V>(document.toString(), variables, { requestPolicy: "network-only" })
		.toPromise();
	if (result.error) throw new Error(describe(result.error));
	if (!result.data) throw new Error("Resposta vazia do servidor.");
	return result.data;
}

export async function mutate<R, V extends object>(
	client: Client,
	document: TypedDocumentString<R, V>,
	variables: V,
): Promise<R> {
	const result = await client.mutation<R, V>(document.toString(), variables).toPromise();
	if (result.error) throw new Error(describe(result.error));
	if (!result.data) throw new Error("Resposta vazia do servidor.");
	return result.data;
}

/** Lança as mensagens de erro de negócio retornadas por uma mutation do Saleor. */
export function assertNoErrors(errors: readonly MutationError[] | null | undefined, context: string) {
	if (errors && errors.length > 0) {
		const detail = errors.map((e) => e.message || e.code || "erro").join("; ");
		throw new Error(`${context}: ${detail}`);
	}
}
