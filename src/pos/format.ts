const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatMoney = (amount: number) => money.format(amount);

/** "12,50" / "12.50" / "R$ 12,50" -> 12.5 (NaN se inválido). */
export function parseMoney(value: string): number {
	const cleaned = value.replace(/[^\d,.-]/g, "");
	if (!cleaned) return 0;
	// Aceita "1.234,56" (pt-BR) e "1234.56".
	const normalized = cleaned.includes(",") ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned;
	return Number(normalized);
}

export const round2 = (value: number) => Math.round(value * 100) / 100;

export const onlyDigits = (value: string) => value.replace(/\D/g, "");

export function isValidCpf(value: string): boolean {
	const digits = onlyDigits(value);
	if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
	for (const size of [9, 10]) {
		let total = 0;
		for (let i = 0; i < size; i++) total += Number(digits[i]) * (size + 1 - i);
		if (((total * 10) % 11) % 10 !== Number(digits[size])) return false;
	}
	return true;
}

export function formatCpf(value: string): string {
	const d = onlyDigits(value).slice(0, 11);
	return d
		.replace(/^(\d{3})(\d)/, "$1.$2")
		.replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
		.replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

/** Telefone com DDD, digitando: "(41) 99999-9999" (celular) ou "(41) 3333-4444". */
export function formatPhone(value: string): string {
	const d = onlyDigits(value).slice(0, 11);
	if (d.length <= 2) return d.length ? `(${d}` : "";
	if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
	if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
	return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Vazio é válido (telefone não é obrigatório). */
export function isValidPhone(value: string): boolean {
	const d = onlyDigits(value);
	if (!d) return true;
	if (d.length !== 10 && d.length !== 11) return false;
	if (Number(d.slice(0, 2)) < 11) return false;
	return d.length === 10 || d[2] === "9";
}

export function isValidCnpj(value: string): boolean {
	const d = onlyDigits(value);
	if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
	for (const size of [12, 13]) {
		const weights = [...Array.from({ length: size - 8 }, (_, i) => size - 7 - i), 9, 8, 7, 6, 5, 4, 3, 2];
		const total = weights.reduce((sum, w, i) => sum + Number(d[i]) * w, 0);
		const check = total % 11 < 2 ? 0 : 11 - (total % 11);
		if (check !== Number(d[size])) return false;
	}
	return true;
}

export function formatCnpj(value: string): string {
	const d = onlyDigits(value).slice(0, 14);
	return d
		.replace(/^(\d{2})(\d)/, "$1.$2")
		.replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
		.replace(/\.(\d{3})(\d)/, ".$1/$2")
		.replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

/** CPF (até 11 dígitos) ou CNPJ (12 a 14), conforme o que foi digitado. */
export const formatCpfCnpj = (value: string) =>
	onlyDigits(value).length > 11 ? formatCnpj(value) : formatCpf(value);
