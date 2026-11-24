"use client";

import { Loader2, Search, UserPlus } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useClient } from "urql";
import { assertNoErrors, mutate, query } from "./api";
import { formatCpf, isValidCpf, onlyDigits } from "./format";
import { inputClass, Modal } from "./Modal";
import {
	PosCustomerCreateDocument,
	PosCustomerSearchDocument,
	type PosCustomerFragment,
} from "@/gql/graphql";

export const customerCpf = (c: PosCustomerFragment) => c.metadata.find((m) => m.key === "cpf")?.value ?? "";

export const customerName = (c: PosCustomerFragment) =>
	[c.firstName, c.lastName].filter(Boolean).join(" ") || c.email;

/** Termo só com dígitos e pontuação de CPF => busca pelo CPF. */
const looksLikeCpf = (term: string) => /^[\d.\-\s]+$/.test(term) && onlyDigits(term).length >= 3;

export function CustomerDialog({
	onSelect,
	onClose,
}: {
	onSelect: (customer: PosCustomerFragment) => void;
	onClose: () => void;
}) {
	const [mode, setMode] = useState<"search" | "create">("search");

	return (
		<Modal title="Cliente" onClose={onClose} wide>
			<div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-black p-1">
				{(
					[
						["search", "Buscar cliente"],
						["create", "Novo cliente"],
					] as const
				).map(([value, label]) => (
					<button
						key={value}
						onClick={() => setMode(value)}
						className={`rounded-lg px-4 py-2 text-sm font-medium ${
							mode === value ? "bg-white text-black" : "text-neutral-400 hover:text-white"
						}`}
					>
						{label}
					</button>
				))}
			</div>
			{mode === "search" ? (
				<CustomerSearch onSelect={onSelect} onCreate={() => setMode("create")} />
			) : (
				<CustomerCreate onCreated={onSelect} />
			)}
		</Modal>
	);
}

function CustomerSearch({
	onSelect,
	onCreate,
}: {
	onSelect: (c: PosCustomerFragment) => void;
	onCreate: () => void;
}) {
	const client = useClient();
	const [term, setTerm] = useState("");
	const [results, setResults] = useState<PosCustomerFragment[] | null>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const value = term.trim();
		if (value.length < 2) {
			setResults(null);
			return;
		}
		let cancelled = false;
		const timer = setTimeout(async () => {
			setLoading(true);
			try {
				const digits = onlyDigits(value);
				let found: PosCustomerFragment[] = [];
				if (looksLikeCpf(value) && digits.length === 11) {
					// CPF completo: busca exata no metadado "cpf".
					const data = await query(client, PosCustomerSearchDocument, {
						metadata: [{ key: "cpf", value: digits }],
					});
					found = data.customers?.edges.map((e) => e.node) ?? [];
				} else if (!looksLikeCpf(value)) {
					const data = await query(client, PosCustomerSearchDocument, { search: value });
					found = data.customers?.edges.map((e) => e.node) ?? [];
				}
				if (!cancelled) {
					setResults(found);
					setError(null);
				}
			} catch (e) {
				if (!cancelled) setError((e as Error).message);
			} finally {
				if (!cancelled) setLoading(false);
			}
		}, 300);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [term, client]);

	const partialCpf = looksLikeCpf(term) && onlyDigits(term).length < 11;

	return (
		<div className="space-y-4">
			<div className="relative">
				<Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-neutral-500" />
				<input
					autoFocus
					value={term}
					onChange={(e) => setTerm(looksLikeCpf(e.target.value) ? formatCpf(e.target.value) : e.target.value)}
					placeholder="Nome ou CPF"
					className={`${inputClass} pl-12`}
				/>
				{loading && (
					<Loader2 className="absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 animate-spin text-neutral-500" />
				)}
			</div>
			{error && <p className="text-sm text-red-400">{error}</p>}
			{partialCpf && <p className="text-sm text-neutral-500">Digite os 11 dígitos do CPF.</p>}
			{results && results.length === 0 && !partialCpf && (
				<div className="rounded-xl border border-dashed border-neutral-800 p-6 text-center text-neutral-400">
					<p className="mb-3">Nenhum cliente encontrado.</p>
					<button
						onClick={onCreate}
						className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 font-semibold text-black hover:bg-neutral-200"
					>
						<UserPlus className="h-4 w-4" /> Cadastrar novo cliente
					</button>
				</div>
			)}
			{results && results.length > 0 && (
				<ul className="space-y-2">
					{results.map((c) => (
						<li key={c.id}>
							<button
								onClick={() => onSelect(c)}
								className="flex w-full items-center justify-between gap-3 rounded-xl border border-neutral-800 px-4 py-3 text-left hover:border-neutral-500"
							>
								<span className="min-w-0">
									<span className="block truncate font-medium">{customerName(c)}</span>
									<span className="block truncate text-xs text-neutral-500">{c.email}</span>
								</span>
								<span className="shrink-0 font-mono text-sm text-neutral-300">
									{customerCpf(c) ? formatCpf(customerCpf(c)) : "sem CPF"}
								</span>
							</button>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

function CustomerCreate({ onCreated }: { onCreated: (c: PosCustomerFragment) => void }) {
	const client = useClient();
	const [form, setForm] = useState({ firstName: "", lastName: "", cpf: "", email: "" });
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
		setForm((f) => ({ ...f, [key]: key === "cpf" ? formatCpf(e.target.value) : e.target.value }));

	const onSubmit = async (event: FormEvent) => {
		event.preventDefault();
		setError(null);
		const cpf = onlyDigits(form.cpf);
		const email = form.email.trim().toLowerCase();
		if (!form.firstName.trim()) return setError("Informe o nome.");
		if (cpf && !isValidCpf(cpf)) return setError("CPF inválido.");
		if (!cpf && !email) return setError("Informe o CPF ou o e-mail do cliente.");

		setSaving(true);
		try {
			const data = await mutate(client, PosCustomerCreateDocument, {
				input: {
					firstName: form.firstName.trim(),
					lastName: form.lastName.trim(),
					// O Saleor exige e-mail; sem e-mail, usa um endereço interno baseado no CPF.
					email: email || `${cpf}@sem-email.oriente.local`,
					isActive: true,
					metadata: cpf ? [{ key: "cpf", value: cpf }] : [],
				},
			});
			assertNoErrors(data.customerCreate?.errors, "Não foi possível cadastrar");
			const user = data.customerCreate?.user;
			if (!user) throw new Error("Não foi possível cadastrar o cliente.");
			onCreated(user);
		} catch (e) {
			setError((e as Error).message);
		} finally {
			setSaving(false);
		}
	};

	return (
		<form onSubmit={onSubmit} className="space-y-4">
			<div className="grid gap-4 sm:grid-cols-2">
				<label className="block">
					<span className="mb-1 block text-sm text-neutral-400">Nome *</span>
					<input autoFocus value={form.firstName} onChange={set("firstName")} className={inputClass} />
				</label>
				<label className="block">
					<span className="mb-1 block text-sm text-neutral-400">Sobrenome</span>
					<input value={form.lastName} onChange={set("lastName")} className={inputClass} />
				</label>
				<label className="block">
					<span className="mb-1 block text-sm text-neutral-400">CPF</span>
					<input
						inputMode="numeric"
						value={form.cpf}
						onChange={set("cpf")}
						placeholder="000.000.000-00"
						className={`${inputClass} font-mono`}
					/>
				</label>
				<label className="block">
					<span className="mb-1 block text-sm text-neutral-400">E-mail</span>
					<input type="email" value={form.email} onChange={set("email")} className={inputClass} />
				</label>
			</div>
			<p className="text-xs text-neutral-500">Informe ao menos o CPF ou o e-mail.</p>
			{error && (
				<p className="text-sm text-red-400" role="alert">
					{error}
				</p>
			)}
			<button
				type="submit"
				disabled={saving}
				className="flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 font-semibold text-black hover:bg-neutral-200 disabled:opacity-50"
			>
				{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
				Cadastrar e selecionar
			</button>
		</form>
	);
}
