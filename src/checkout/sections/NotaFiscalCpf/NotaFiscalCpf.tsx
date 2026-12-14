import { useEffect, useRef, useState } from "react";
import { gql, useMutation, useQuery } from "urql";
import { Divider } from "@/checkout/components/Divider";
import { useCheckout } from "@/checkout/hooks/useCheckout";
import { useUser } from "@/checkout/hooks/useUser";
import { formatCpf, isValidCpf, onlyDigits } from "@/pos/format";

/**
 * "CPF na nota fiscal": grava o CPF escolhido no metadado público do checkout
 * (chave `nfe_cpf`). Ao finalizar, o Saleor copia o metadado do checkout para o
 * pedido, onde a integração de NF lê. Pode ser o CPF do cadastro, outro, ou de
 * quem nem tem conta. Sem a chave = nota sem CPF.
 */
export const NFE_CPF_KEY = "nfe_cpf";

const CheckoutCpfQuery = gql`
	query checkoutNfeCpf($id: ID!) {
		checkout(id: $id) {
			id
			nfeCpf: metafield(key: "nfe_cpf")
		}
	}
`;

const MyCpfQuery = gql`
	query myCpf {
		me {
			id
			cpf: metafield(key: "cpf")
		}
	}
`;

const UpdateMetadata = gql`
	mutation checkoutNfeCpfUpdate($id: ID!, $value: String!) {
		updateMetadata(id: $id, input: [{ key: "nfe_cpf", value: $value }]) {
			errors {
				message
			}
		}
	}
`;

const DeleteMetadata = gql`
	mutation checkoutNfeCpfDelete($id: ID!) {
		deleteMetadata(id: $id, keys: ["nfe_cpf"]) {
			errors {
				message
			}
		}
	}
`;

type Status = "idle" | "saving" | "saved" | "error";

export const NotaFiscalCpf = () => {
	const { checkout } = useCheckout();
	const { user } = useUser();
	const checkoutId = checkout?.id;

	const [{ data: checkoutData }] = useQuery<{ checkout: { nfeCpf: string | null } | null }>({
		query: CheckoutCpfQuery,
		variables: { id: checkoutId },
		pause: !checkoutId,
		requestPolicy: "network-only",
	});
	const [{ data: meData }] = useQuery<{ me: { cpf: string | null } | null }>({
		query: MyCpfQuery,
		pause: !user,
	});
	const [, updateMetadata] = useMutation(UpdateMetadata);
	const [, deleteMetadata] = useMutation(DeleteMetadata);

	const savedCpf = checkoutData?.checkout?.nfeCpf ?? "";
	const profileCpf = meData?.me?.cpf ?? "";

	const [enabled, setEnabled] = useState(false);
	const [cpf, setCpf] = useState("");
	const [status, setStatus] = useState<Status>("idle");
	const lastSaved = useRef<string | null>(null);
	const initialized = useRef(false);

	// Estado inicial: o CPF já salvo no checkout (ex.: recarregou a página) ou o do cadastro.
	useEffect(() => {
		if (initialized.current || !checkoutData) return;
		initialized.current = true;
		lastSaved.current = savedCpf || null;
		if (savedCpf) {
			setEnabled(true);
			setCpf(formatCpf(savedCpf));
		}
	}, [checkoutData, savedCpf]);

	useEffect(() => {
		if (profileCpf && !cpf && !savedCpf) setCpf(formatCpf(profileCpf));
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [profileCpf]);

	const digits = onlyDigits(cpf);
	const complete = digits.length === 11;
	const valid = complete && isValidCpf(digits);

	// Salva sozinho: marcado + CPF válido grava; desmarcado apaga.
	useEffect(() => {
		if (!checkoutId || !initialized.current) return;
		const target = enabled && valid ? digits : null;
		if (enabled && !valid) return; // ainda digitando ou inválido: não mexe no que está salvo
		if (target === lastSaved.current) return;

		setStatus("saving");
		const request = target
			? updateMetadata({ id: checkoutId, value: target })
			: deleteMetadata({ id: checkoutId });
		void request.then((result) => {
			const failed =
				result.error ||
				(result.data as Record<string, { errors: unknown[] }> | undefined)?.[
					target ? "updateMetadata" : "deleteMetadata"
				]?.errors?.length;
			if (failed) return setStatus("error");
			lastSaved.current = target;
			setStatus(target ? "saved" : "idle");
		});
	}, [checkoutId, enabled, valid, digits, updateMetadata, deleteMetadata]);

	if (!checkoutId) return null;

	return (
		<>
			<Divider />
			<div className="py-4" data-testid="notaFiscalCpf">
				<label className="inline-flex cursor-pointer items-center gap-x-2">
					<input
						type="checkbox"
						checked={enabled}
						onChange={(e) => setEnabled(e.target.checked)}
						className="rounded border-neutral-300 text-neutral-600 shadow-sm focus:border-neutral-300 focus:ring focus:ring-neutral-200 focus:ring-opacity-50 focus:ring-offset-0"
					/>
					<span className="font-bold">CPF na nota fiscal</span>
				</label>

				{enabled && (
					<div className="mt-3 max-w-xs space-y-1">
						<label className="flex flex-col">
							<span className="text-xs text-neutral-700">CPF</span>
							<input
								inputMode="numeric"
								autoComplete="off"
								placeholder="000.000.000-00"
								value={cpf}
								onChange={(e) => setCpf(formatCpf(e.target.value))}
								className={
									"mt-0.5 w-full appearance-none rounded-md border-neutral-300 shadow-sm transition-colors focus:border-neutral-300 focus:outline-none focus:ring focus:ring-neutral-200 focus:ring-opacity-50" +
									(complete && !valid ? " border-red-300" : "")
								}
							/>
						</label>
						{complete && !valid ? (
							<p className="text-sm text-red-500">CPF inválido. Confira os números.</p>
						) : status === "error" ? (
							<p className="text-sm text-red-500">Não foi possível salvar o CPF. Tente de novo.</p>
						) : status === "saved" && valid ? (
							<p className="text-sm text-green-700">A nota será emitida para este CPF.</p>
						) : (
							<p className="text-xs text-neutral-500">Pode ser o seu CPF ou o de outra pessoa.</p>
						)}
						{profileCpf && digits !== profileCpf && (
							<button
								type="button"
								onClick={() => setCpf(formatCpf(profileCpf))}
								className="text-xs text-neutral-600 underline"
							>
								Usar o CPF do meu cadastro
							</button>
						)}
					</div>
				)}
			</div>
		</>
	);
};
